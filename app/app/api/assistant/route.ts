import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { getRestaurant } from "@/lib/services/restaurants";
import { streamAssistant, generationBusy } from "@/lib/services/assistant";
import { ensureWarmed, noteAsk } from "@/lib/services/warm";
import { recordExchange, closeTranscript, saveFeedback } from "@/lib/services/chat-log";
import { guestAction } from "@/lib/services/guest";
import { simpleLabel } from "@/lib/services/sessions";
import { tooManyHits, clearHits, clientKey } from "@/lib/api/ratelimit";
import { token } from "@/lib/core/crypto";

// Per-restaurant assistant chat (scope §25), self-hosted via Ollama.
// Tenant resolved exactly like menu search (?t= table token, ?s= slug,
// else the host tenant). The assistant only ever sees that tenant's own
// knowledge document. Replies STREAM back as NDJSON lines:
// {t:"tok",s} … {t:"done",reply,dishes} or {t:"err",error}.
// Limits: 20 messages per visitor session per restaurant; at most 2
// concurrent generations on this box — beyond that, a polite busy reply.
export async function POST(req: NextRequest) {
  await ensureSeeded();
  const body = (await req.json().catch(() => ({}))) as { t?: string; s?: string; action?: string; endReason?: string; rating?: number; feedback?: string; messages?: { role: string; text: string }[] };
  const db = getDb();
  let restaurant: typeof T.restaurants.$inferSelect | null = null;
  let tableRow: typeof T.diningTables.$inferSelect | null = null;
  if (body.t) {
    tableRow = (await db.select().from(T.diningTables).where(eq(T.diningTables.qrToken, body.t)).limit(1))[0] ?? null;
    if (tableRow) restaurant = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, tableRow.restaurantId)).limit(1))[0] ?? null;
  } else if (body.s) {
    restaurant = (await db.select().from(T.restaurants).where(eq(T.restaurants.slug, body.s)).limit(1))[0] ?? null;
  } else {
    restaurant = await getRestaurant();
  }
  if (!restaurant || restaurant.status === "suspended") {
    return NextResponse.json({ error: "Assistant unavailable" }, { status: 404 });
  }
  if (restaurant.assistantEnabled !== 1) {
    return NextResponse.json({ error: "Assistant is off" }, { status: 403 });
  }
  const c = await cookies();
  let sid = c.get("tt_ask")?.value;
  if (!sid) {
    sid = token(12);
    c.set("tt_ask", sid, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 4 });
  }
  if (body.action === "end") {
    // "End chat": close the server transcript (with any end-screen
    // feedback), rotate the visitor session and drop the old session's
    // rate-limit bucket, so the fresh chat starts with a fresh budget
    // and no carried context (the client also clears its local copy).
    const reason = ["manual", "auto", "limit", "staff"].includes(body.endReason ?? "") ? (body.endReason as string) : "manual";
    await closeTranscript(restaurant.id, sid, reason, { rating: body.rating ?? null, comment: body.feedback ?? null });
    clearHits(`ask:${restaurant.id}:${sid}`);
    const fresh = token(12);
    c.set("tt_ask", fresh, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 4 });
    return NextResponse.json({ ok: true });
  }
  if (body.action === "feedback") {
    await saveFeedback(restaurant.id, sid, typeof body.rating === "number" ? body.rating : null, typeof body.feedback === "string" ? body.feedback : null);
    return NextResponse.json({ ok: true });
  }
  if (body.action === "staff") {
    // The human escape hatch. Dine-in: raise a real waiter call on the
    // table's open session through the guest service (same dedupe and
    // "already on their way" rules as the Call staff button). Website:
    // hand back the restaurant's phone/address for the client to show.
    if (body.t) {
      const res = await guestAction(body.t, { action: "call", reason: "Help — from chat" });
      if (res.status === 200) {
        await closeTranscript(restaurant.id, sid, "staff");
        return NextResponse.json({ ok: true, called: true });
      }
      const err = (res.body as { error?: string })?.error ?? "Could not call staff";
      return NextResponse.json({ error: err }, { status: res.status === 403 ? 200 : res.status });
    }
    return NextResponse.json({ ok: true, phone: restaurant.phone || "", address: restaurant.address || "" });
  }
  // Hourly per-IP cap per restaurant: the session cap below resets
  // when a guest ends a chat (by design), so this is the brake that
  // survives rotation and bounds one person's total hourly load.
  if (tooManyHits(`askip:${restaurant.id}:${clientKey(req)}`, 60, 60 * 60 * 1000)) {
    return NextResponse.json({ error: "You've hit the chat limit for now — our staff can help from here.", limit: true }, { status: 429 });
  }
  if (tooManyHits(`ask:${restaurant.id}:${sid}`, 20, 2 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "You've asked a lot of questions — give it a little while, or ask our staff and they'll be happy to help.", limit: true }, { status: 429 });
  }
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .slice(-8);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Ask a question first" }, { status: 400 });
  }
  // Per-session serialization: a guest's own requests (two tabs, the
  // site + the embed, a double-tap that slipped past the UI) queue
  // behind each other instead of competing for the 2 generation slots
  // and halving each other's speed. Bounded wait; then the polite busy.
  const askKey = `ask:${restaurant.id}:${sid}`;
  const waitStart = Date.now();
  while (activeAsks.has(askKey) && Date.now() - waitStart < 30000) {
    await new Promise((res) => setTimeout(res, 400));
  }
  if (activeAsks.has(askKey) || generationBusy()) {
    return NextResponse.json({ error: "The assistant is helping other guests right now — give it a few seconds and ask again." }, { status: 503 });
  }
  activeAsks.add(askKey);
  ensureWarmed();
  noteAsk(restaurant.id);
  const r = restaurant;
  // Transcript capture: the settled exchange (the guest's question +
  // the authoritative final reply, or the error line the guest saw)
  // is appended to the server-side transcript as the stream settles.
  const chatContext: "dinein" | "website" = body.t ? "dinein" : "website";
  const chatTableLabel = tableRow ? await simpleLabel(tableRow.id).catch(() => null) : null;
  const lastUserText = messages[messages.length - 1].text;
  let recorded = false;
  const recordOnce = (assistantText: string) => {
    if (recorded) return;
    recorded = true;
    recordExchange(r.id, sid as string, chatContext, chatTableLabel, lastUserText, assistantText);
  };
  // End-to-end abort: when the guest taps Stop (or closes the sheet),
  // the client disconnects → the stream's cancel() fires → the Ollama
  // generation is aborted server-side too, not just hidden.
  const ac = new AbortController();
  req.signal.addEventListener("abort", () => ac.abort(), { once: true });
  const release = () => activeAsks.delete(askKey);
  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      const push = (obj: unknown) => { try { controller.enqueue(enc.encode(JSON.stringify(obj) + "\n")); } catch { /* stream gone */ } };
      try {
        // Keepalive: while the generator works (prompt eval, a slow
        // patch, the completeness retry), a ping goes out every ~3.5s
        // so the client's no-progress clock measures TOKENS FLOWING,
        // never total duration — a working server never reads as hung.
        const gen = streamAssistant(r, messages, ac.signal);
        let pendingNext: Promise<IteratorResult<import("@/lib/services/assistant").AskEvent>> = gen.next();
        for (;;) {
          const raced = await Promise.race([
            pendingNext.then((v) => ({ kind: "ev" as const, v }), () => ({ kind: "ev" as const, v: { done: true, value: undefined } as IteratorResult<import("@/lib/services/assistant").AskEvent> })),
            new Promise<{ kind: "ping" }>((res) => setTimeout(() => res({ kind: "ping" }), 3500)),
          ]);
          if (raced.kind === "ping") { push({ t: "ping" }); continue; }
          if (raced.v.done) break;
          push(raced.v.value);
          if (raced.v.value?.t === "done") recordOnce(raced.v.value.reply ?? "");
          else if (raced.v.value?.t === "err") recordOnce(raced.v.value.error ?? "");
          pendingNext = gen.next();
        }
      } catch {
        if (!ac.signal.aborted) {
          push({ t: "err", error: "I can't answer right now — the menu search above can help, or ask our staff." });
        }
      } finally {
        release();
      }
      try { controller.close(); } catch { /* already cancelled */ }
    },
    cancel() { ac.abort(); release(); },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}

// Visitor sessions with a generation currently in flight (see the
// serialization note in POST).
const activeAsks = new Set<string>();
