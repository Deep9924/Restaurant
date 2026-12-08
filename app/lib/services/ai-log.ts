import { lt, gte } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now, dayStartInTimezone } from "@/lib/core/time";
import type { AttemptRecord } from "@/lib/core/ai-chain";

// AI provider-chain tracking (scope §25 addendum, 2026-12-08): every
// generation attempt — the winner and each failed attempt — lands one
// metadata-only row in ai_generations (never prompts, answers, or
// keys). Writes are a single cheap insert and fail-soft: a tracking
// failure must never affect a guest's answer. Retention: rows older
// than 365 days are pruned at most once a day, piggybacked on the
// write path (no separate sweep exists to ride). A year of history
// is kept deliberately — the chain order is tuned from this data and
// a row costs ~200 bytes.

const RETENTION_MS = 365 * 24 * 3600 * 1000;
const PRUNE_EVERY_MS = 24 * 3600 * 1000;
let lastPruneAt = 0;

export function logAiGeneration(restaurantId: number, surface: string, rec: AttemptRecord): void {
  void (async () => {
    try {
      const db = getDb();
      await db.insert(T.aiGenerations).values({
        restaurantId, surface, provider: rec.providerId, model: rec.model,
        ttftMs: rec.ttftMs, totalMs: Math.max(0, Math.round(rec.totalMs)),
        outcome: rec.outcome, fellBackFrom: rec.fellBackFrom, createdAt: now(),
      });
      const t = Date.now();
      if (t - lastPruneAt > PRUNE_EVERY_MS) {
        lastPruneAt = t;
        await db.delete(T.aiGenerations).where(lt(T.aiGenerations.createdAt, now() - RETENTION_MS));
      }
    } catch { /* tracking is best-effort */ }
  })();
}

export interface AiUsageRow {
  surface: string;
  provider: string;
  model: string;
  attempts: number;
  served: number;
  servedPct: number;
  /** Mean total latency of SERVED attempts (failed attempts' totals
      are timeouts/rejections, not comparable answer times). */
  avgTotalMs: number | null;
  /** Share of this provider's attempts that did NOT serve — the
      chain fell back away from it. */
  fellBackPct: number;
}

function aggregate(rows: (typeof T.aiGenerations.$inferSelect)[], since: number): AiUsageRow[] {
  const groups = new Map<string, { surface: string; provider: string; model: string; attempts: number; served: number; servedTotal: number; latest: number }>();
  for (const r of rows) {
    if (r.createdAt < since) continue;
    const key = `${r.surface} ${r.provider}`;
    const g = groups.get(key) ?? { surface: r.surface, provider: r.provider, model: r.model, attempts: 0, served: 0, servedTotal: 0, latest: 0 };
    g.attempts += 1;
    if (r.outcome === "served") { g.served += 1; g.servedTotal += r.totalMs; }
    if (r.createdAt >= g.latest) { g.latest = r.createdAt; g.model = r.model; }
    groups.set(key, g);
  }
  return [...groups.values()]
    .map((g) => ({
      surface: g.surface, provider: g.provider, model: g.model,
      attempts: g.attempts, served: g.served,
      servedPct: g.attempts ? Math.round((g.served / g.attempts) * 100) : 0,
      avgTotalMs: g.served ? Math.round(g.servedTotal / g.served) : null,
      fellBackPct: g.attempts ? Math.round(((g.attempts - g.served) / g.attempts) * 100) : 0,
    }))
    .sort((a, b) => a.surface.localeCompare(b.surface) || b.attempts - a.attempts);
}

/** Platform-admin "AI usage": today and the last 7 days (including
    today), per provider per surface — the data the chain order is
    tuned from. Reads at most 7 days of metadata rows. */
export async function aiUsageStats(): Promise<{ today: AiUsageRow[]; last7: AiUsageRow[] }> {
  const db = getDb();
  const weekAgo = now() - 7 * 24 * 3600 * 1000;
  const rows = await db.select().from(T.aiGenerations).where(gte(T.aiGenerations.createdAt, weekAgo));
  return {
    today: aggregate(rows, dayStartInTimezone("America/Regina")),
    last7: aggregate(rows, weekAgo),
  };
}
