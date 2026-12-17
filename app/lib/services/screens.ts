import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { resolveTenant } from "@/lib/services/tenancy";
import { issueDeviceCredential } from "@/lib/services/devices";
import { J } from "@/lib/core/json";

// Screen pairing: owner adds a screen in Settings → Screens, which issues a
// 6-digit code. On the new device, open /pair, enter the code, and the screen
// is marked paired and sent to its role view. Codes are single-use and
// attempts are throttled — a paired code can never be redeemed twice.
// Pairing also issues this device its long-lived credential (scope §21):
// from now on staff PINs work in this browser, and only in this browser,
// until the owner revokes the screen.
export async function redeemPairingCode(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const key = `pair:${clientKey(req)}`;
  if (isLocked(key)) {
    return fail(429, "Too many pairing attempts — wait a few minutes");
  }
  const db = getDb();
  const rows = await db.select().from(T.screens).where(eq(T.screens.code, String(body.code ?? ""))).limit(1);
  if (!rows.length) {
    recordFailure(key, 10, 15 * 60 * 1000, 5 * 60 * 1000);
    return fail(404, "Code not recognised");
  }
  const sc = rows[0];
  // Tenant isolation: on a tenant's own host, only that tenant's screens
  // can pair. (On the platform host the unguessable, throttled, single-use
  // code itself is the credential, as before.)
  const t = await resolveTenant();
  if (t.via !== "platform" && (!t.tenant || sc.restaurantId !== t.tenant.id)) {
    recordFailure(key, 10, 15 * 60 * 1000, 5 * 60 * 1000);
    return fail(404, "Code not recognised");
  }
  if (sc.status !== "pending") {
    recordFailure(key, 10, 15 * 60 * 1000, 5 * 60 * 1000);
    return fail(409, "That code has already been used — ask the owner for a new one");
  }
  clearFailures(key);
  await db.update(T.screens).set({ status: "paired", lastSeenAt: now() }).where(eq(T.screens.id, sc.id));
  const deviceToken = await issueDeviceCredential({ restaurantId: sc.restaurantId, screenId: sc.id, name: sc.name, role: sc.role });
  return ok({ screen: { id: sc.id, name: sc.name, role: sc.role, moduleOrder: J<string[]>(sc.moduleOrderJson, []) }, deviceToken });
}
