import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { warmTenantPrefix } from "@/lib/services/assistant";

// Pre-warming (scope §25): no guest should pay the cold-start cost.
// The model stays resident in Ollama (keep_alive -1), and each tenant's
// knowledge document forms a FIXED prompt prefix (system + doc first,
// the guest's question last), so Ollama's prompt-prefix KV cache does
// the work — a warm-up is a 1-token generation using the exact prefix a
// real question will use (warmTenantPrefix lives in assistant.ts so the
// prefix string is shared, never duplicated).
//
// Warm-up runs: (1) once per app process, triggered by ordinary traffic
// (marketplace / assistant routes call ensureWarmed), for all listed,
// active, assistant-enabled tenants; (2) immediately after a menu /
// specials / settings edit invalidates a tenant's document (owner
// actions call warmTenant); (3) on a light interval for tenants with
// traffic in the last hour. RAM discipline: at most MAX_WARM tenant
// prefixes are kept warm, most-recently-active first; a cold tenant's
// first question still works, just slower, and warms itself.

const MAX_WARM = 8;
const lastAskAt = new Map<number, number>();
let booted = false;
let timerStarted = false;

export function noteAsk(restaurantId: number) {
  lastAskAt.set(restaurantId, Date.now());
}

export async function warmTenant(restaurantId: number) {
  const db = getDb();
  const r = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, restaurantId)).limit(1))[0];
  if (!r || r.status !== "active" || r.assistantEnabled !== 1) return;
  await warmTenantPrefix(r).catch(() => {});
}

export function ensureWarmed() {
  if (booted) return;
  booted = true;
  void (async () => {
    try {
      const db = getDb();
      const rows = await db.select().from(T.restaurants).where(eq(T.restaurants.listed, 1));
      const targets = rows.filter((r) => r.status === "active" && r.assistantEnabled === 1).slice(0, MAX_WARM);
      // Two passes: Ollama's prefix cache is per-slot, and with two
      // slots a second pass makes it likely both slots hold each
      // tenant's prefix — a guest question then hits cache whichever
      // slot it lands on.
      for (const r of targets) await warmTenant(r.id);
      for (const r of targets) await warmTenant(r.id);
    } catch { /* best-effort */ }
  })();
  if (!timerStarted) {
    timerStarted = true;
    const t = setInterval(() => {
      const cutoff = Date.now() - 60 * 60 * 1000;
      const recent = [...lastAskAt.entries()]
        .filter(([, at]) => at > cutoff)
        .sort((a, b) => b[1] - a[1])
        .slice(0, MAX_WARM)
        .map(([id]) => id);
      for (const id of recent) void warmTenant(id);
    }, 9 * 60 * 1000);
    (t as unknown as { unref?: () => void }).unref?.();
  }
}
