import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { getRestaurant } from "@/lib/services/restaurants";
import { streamAssistant, generationBusy } from "@/lib/services/assistant";
import { ensureWarmed, noteAsk } from "@/lib/services/warm";
import { tooManyHits } from "@/lib/api/ratelimit";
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
  const body = (await req.json().catch(() => ({}))) as { t?: string; s?: string; messages?: { role: string; text: string }[] };
  const db = getDb();
  let restaurant: typeof T.restaurants.$inferSelect | null = null;
  if (body.t) {
    const table = (await db.select().from(T.diningTables).where(eq(T.diningTables.qrToken, body.t)).limit(1))[0];
    if (table) restaurant = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, table.restaurantId)).limit(1))[0] ?? null;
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
  if (tooManyHits(`ask:${restaurant.id}:${sid}`, 20, 2 * 60 * 60 * 1000)) {
    return NextResponse.json({ error: "You've asked a lot of questions — give it a little while, or ask our staff and they'll be happy to help." }, { status: 429 });
  }
  const messages = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => m && typeof m.text === "string" && m.text.trim())
    .slice(-8);
  if (!messages.length || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Ask a question first" }, { status: 400 });
  }
  if (generationBusy()) {
    return NextResponse.json({ error: "The assistant is helping other guests right now — give it a few seconds and ask again." }, { status: 503 });
  }
  ensureWarmed();
  noteAsk(restaurant.id);
  const r = restaurant;
  const stream = new ReadableStream({
    async start(controller) {
      const enc = new TextEncoder();
      try {
        for await (const ev of streamAssistant(r, messages)) {
          controller.enqueue(enc.encode(JSON.stringify(ev) + "\n"));
        }
      } catch {
        controller.enqueue(enc.encode(JSON.stringify({ t: "err", error: "I can't answer right now — the menu search above can help, or ask our staff." }) + "\n"));
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson", "cache-control": "no-store" } });
}
