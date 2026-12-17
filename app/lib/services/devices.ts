import { cookies, headers as nextHeaders } from "next/headers";
import { eq, and, isNull } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { token, sha } from "@/lib/core/crypto";

// Paired-device credentials (login-model redesign, scope §21): a staff PIN
// is only a quick unlock — it works on a device the owner has PAIRED. Pairing
// (the /pair code flow, or the owner's "Pair this device") issues a
// long-lived random credential: the raw value lives only in an httpOnly
// cookie on that device; the server stores its SHA-256 hash, tied to the
// tenant + a role scope. Revoking the screen in the owner's Screens list
// stamps revokedAt and every PIN attempt from that device fails at once.
export const DEVICE_COOKIE = "tt_paired";
const DEVICE_MAX_AGE = 60 * 60 * 24 * 365; // 1 year

export type PairedDevice = typeof T.pairedDevices.$inferSelect;

export async function issueDeviceCredential(args: { restaurantId: number; screenId: number; name: string; role: string }): Promise<string> {
  const db = getDb();
  const raw = token(32);
  await db.insert(T.pairedDevices).values({
    restaurantId: args.restaurantId, screenId: args.screenId, tokenHash: sha(raw),
    name: args.name, role: args.role, createdAt: now(), lastSeenAt: now(), revokedAt: null,
  });
  const c = await cookies();
  c.set(DEVICE_COOKIE, raw, { httpOnly: true, sameSite: "lax", path: "/", maxAge: DEVICE_MAX_AGE });
  return raw;
}

export async function currentPairedDevice(headers?: Headers): Promise<PairedDevice | null> {
  const c = await cookies();
  const requestHeaders = headers ?? await nextHeaders();
  const raw = requestHeaders.get("x-device-token") ?? c.get(DEVICE_COOKIE)?.value;
  if (!raw) return null;
  const db = getDb();
  const rows = await db.select().from(T.pairedDevices)
    .where(and(eq(T.pairedDevices.tokenHash, sha(raw)), isNull(T.pairedDevices.revokedAt))).limit(1);
  return rows.length ? rows[0] : null;
}

export async function touchDevice(id: number) {
  const db = getDb();
  await db.update(T.pairedDevices).set({ lastSeenAt: now() }).where(eq(T.pairedDevices.id, id));
}

// Revoke every live credential issued for a screen (owner pressed Revoke, or
// the screen was removed). Takes effect on the very next PIN attempt because
// authentication re-reads the device row every time.
export async function revokeDevicesForScreen(screenId: number) {
  const db = getDb();
  await db.update(T.pairedDevices).set({ revokedAt: now() })
    .where(and(eq(T.pairedDevices.screenId, screenId), isNull(T.pairedDevices.revokedAt)));
}

// Role scope of a paired device: a kitchen display unlocks kitchen PINs
// only; staff / POS / owner screens unlock the floor roles. The OWNER role
// itself is never PIN-unlockable (password login only, scope §21).
export function deviceAllows(deviceRole: string, staffRole: string): boolean {
  if (staffRole === "owner") return false;
  if (deviceRole === "kitchen") return staffRole === "kitchen";
  return ["server", "manager", "kitchen"].includes(staffRole);
}
