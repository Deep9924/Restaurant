import { and, desc, eq, isNull, lt } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";

// Server-side assistant chat transcripts (scope §25 addendum,
// 2026-12-08). One row per visitor chat (keyed by the tt_ask visitor
// session), appended exchange by exchange as answers settle. Purpose:
// the owner can spot abuse (limit-hammering, junk floods) and read
// answer quality; the end-of-chat rating/suggestion lands on the same
// row. Retention: 90 days, pruned at most once a day on the write
// path, the same piggyback pattern as ai-log. All writes fail-soft —
// a logging failure must never affect a guest's answer.

const RETENTION_MS = 90 * 24 * 3600 * 1000;
const PRUNE_EVERY_MS = 24 * 3600 * 1000;
let lastPruneAt = 0;

export interface ChatMsg { role: "user" | "assistant"; text: string; at: number }

async function openRow(restaurantId: number, visitorSid: string) {
  const db = getDb();
  const rows = await db.select().from(T.chatTranscripts)
    .where(and(eq(T.chatTranscripts.restaurantId, restaurantId), eq(T.chatTranscripts.visitorSid, visitorSid), isNull(T.chatTranscripts.endedAt)))
    .orderBy(desc(T.chatTranscripts.id)).limit(1);
  return rows[0] ?? null;
}

async function maybePrune() {
  const t = Date.now();
  if (t - lastPruneAt < PRUNE_EVERY_MS) return;
  lastPruneAt = t;
  try {
    await getDb().delete(T.chatTranscripts).where(lt(T.chatTranscripts.updatedAt, now() - RETENTION_MS));
  } catch { /* best-effort */ }
}

/** Append one settled exchange (guest question + the final answer the
    guest actually saw) to the visitor's open transcript, creating it
    on first use. */
export function recordExchange(restaurantId: number, visitorSid: string, context: "dinein" | "website", tableLabel: string | null, userText: string, assistantText: string): void {
  void (async () => {
    try {
      const db = getDb();
      const at = now();
      const pair: ChatMsg[] = [
        { role: "user", text: userText.slice(0, 2000), at },
        { role: "assistant", text: assistantText.slice(0, 4000), at },
      ];
      const row = await openRow(restaurantId, visitorSid);
      if (row) {
        const msgs = [...(JSON.parse(row.messagesJson) as ChatMsg[]), ...pair].slice(-100);
        await db.update(T.chatTranscripts).set({ messagesJson: JSON.stringify(msgs), updatedAt: at })
          .where(eq(T.chatTranscripts.id, row.id));
      } else {
        await db.insert(T.chatTranscripts).values({
          restaurantId, visitorSid, context, tableLabel,
          messagesJson: JSON.stringify(pair), startedAt: at, updatedAt: at,
        });
      }
      await maybePrune();
    } catch { /* best-effort */ }
  })();
}

/** Close the visitor's open transcript (End chat, auto-end, limit,
    staff escalation). Feedback, when given, lands on the same row. */
export async function closeTranscript(restaurantId: number, visitorSid: string, reason: string, feedback?: { rating?: number | null; comment?: string | null }): Promise<void> {
  try {
    const row = await openRow(restaurantId, visitorSid);
    if (!row) return;
    const patch: Partial<typeof T.chatTranscripts.$inferInsert> = { endedAt: now(), endReason: reason, updatedAt: now() };
    if (feedback?.rating) patch.rating = Math.min(5, Math.max(1, Math.round(feedback.rating)));
    if (feedback?.comment) patch.feedback = feedback.comment.slice(0, 500);
    await getDb().update(T.chatTranscripts).set(patch).where(eq(T.chatTranscripts.id, row.id));
  } catch { /* best-effort */ }
}

/** Save feedback on the still-open transcript (the end screen submits
    before the close lands). */
export async function saveFeedback(restaurantId: number, visitorSid: string, rating: number | null, comment: string | null): Promise<void> {
  try {
    const row = await openRow(restaurantId, visitorSid);
    if (!row) return;
    const patch: Partial<typeof T.chatTranscripts.$inferInsert> = { updatedAt: now() };
    if (rating) patch.rating = Math.min(5, Math.max(1, Math.round(rating)));
    if (comment) patch.feedback = comment.slice(0, 500);
    await getDb().update(T.chatTranscripts).set(patch).where(eq(T.chatTranscripts.id, row.id));
  } catch { /* best-effort */ }
}

export interface TranscriptSummary {
  id: number; context: string; tableLabel: string | null;
  startedAt: number; updatedAt: number; endedAt: number | null; endReason: string | null;
  rating: number | null; feedback: string | null; messageCount: number; preview: string;
}

function parseMsgs(json: string): ChatMsg[] {
  try { const v = JSON.parse(json) as ChatMsg[]; return Array.isArray(v) ? v : []; } catch { return []; }
}

export async function listTranscripts(restaurantId: number): Promise<TranscriptSummary[]> {
  const rows = await getDb().select().from(T.chatTranscripts)
    .where(eq(T.chatTranscripts.restaurantId, restaurantId))
    .orderBy(desc(T.chatTranscripts.updatedAt)).limit(100);
  return rows.map((r) => {
    const msgs = parseMsgs(r.messagesJson);
    const firstUser = msgs.find((m) => m.role === "user");
    return {
      id: r.id, context: r.context, tableLabel: r.tableLabel,
      startedAt: r.startedAt, updatedAt: r.updatedAt, endedAt: r.endedAt, endReason: r.endReason,
      rating: r.rating, feedback: r.feedback, messageCount: msgs.length,
      preview: (firstUser?.text ?? "").slice(0, 90),
    };
  });
}

export async function getTranscript(restaurantId: number, id: number) {
  const rows = await getDb().select().from(T.chatTranscripts)
    .where(and(eq(T.chatTranscripts.restaurantId, restaurantId), eq(T.chatTranscripts.id, id))).limit(1);
  const r = rows[0];
  if (!r) return null;
  return { ...r, messages: parseMsgs(r.messagesJson) };
}
