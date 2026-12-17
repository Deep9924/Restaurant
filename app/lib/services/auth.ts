import { cookies, headers as nextHeaders } from "next/headers";
import { eq, gt, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { token, pinHash, passwordHash, pinMatches, passwordMatches, isLegacySecret } from "@/lib/core/crypto";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { getRestaurant } from "@/lib/services/restaurants";
import { currentPairedDevice, deviceAllows, touchDevice } from "@/lib/services/devices";
import { audit } from "@/lib/services/audit";

export type StaffSafe = Omit<typeof T.staffUsers.$inferSelect, "pinHash" | "passwordHash">;

export async function createStaffSession(staffId: number) {
  const db = getDb();
  const t = token();
  await db.insert(T.authSessions).values({ token: t, staffId, createdAt: now(), expiresAt: now() + 1000 * 60 * 60 * 12 });
  const c = await cookies();
  c.set("tt_staff", t, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return t;
}
export async function currentStaff(headers?: Headers): Promise<StaffSafe | null> {
  const c = await cookies();
  const requestHeaders = headers ?? await nextHeaders();
  const bearer = requestHeaders.get("authorization")?.match(/^Bearer\s+(.+)$/i)?.[1];
  const t = bearer ?? c.get("tt_staff")?.value;
  if (!t) return null;
  const db = getDb();
  const rows = await db.select().from(T.authSessions)
    .where(and(eq(T.authSessions.token, t), gt(T.authSessions.expiresAt, now()))).limit(1);
  if (!rows.length) return null;
  const staff = await db.select().from(T.staffUsers).where(eq(T.staffUsers.id, rows[0].staffId)).limit(1);
  if (!staff.length || staff[0].active !== 1) return null;
  const { pinHash: _p, passwordHash: _w, ...safe } = staff[0];
  return safe;
}
export async function clearStaffSession() {
  const c = await cookies();
  const t = c.get("tt_staff")?.value;
  if (t) { const db = getDb(); await db.delete(T.authSessions).where(eq(T.authSessions.token, t)); }
  c.delete("tt_staff");
}

const FAILS = { max: 10, windowMs: 15 * 60 * 1000, lockMs: 5 * 60 * 1000 };

// Sign-in / sign-out. Login model (scope §21, the Square/Clover pattern):
// email + password is the ONLY browser login for owner/manager-level
// access — the owner PIN is not a web credential at all. A staff PIN is a
// quick unlock that works ONLY from a paired device (see devices.ts): an
// unpaired browser is rejected and the attempt is audit-logged, on top of
// the same rate limiting. Legacy unsalted hashes are transparently
// re-hashed to scrypt on a successful sign-in.
export async function authenticate(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const db = getDb();
  if (body.action === "logout") { await clearStaffSession(); return ok({ ok: true }); }

  const key = `auth:${clientKey(req)}`;
  if (isLocked(key)) {
    return fail(429, "Too many sign-in attempts — wait a few minutes and try again");
  }

  // Tenant isolation (scope §20): sign-in is scoped to the tenant resolved
  // from this request's Host. A PIN or password from restaurant A must
  // never sign anyone in at restaurant B — each restaurant's staff sign in
  // on their own subdomain / domain (the platform host falls back to the
  // first tenant, as before tenancy).
  const tenant = await getRestaurant();
  // Suspended tenant (platform admin, scope §24): nobody signs in — staff
  // and owner alike — until the operator lifts it. Data is untouched.
  if (tenant.status === "suspended") {
    return fail(403, "This restaurant is currently closed");
  }

  // Testing mode (owner-controlled, default OFF): while ON for this
  // tenant, staff enter by tapping their name — no PIN and no paired
  // device. Every entry is audit-logged as a test-mode entry. The owner
  // role is never available here: owner access stays password-only.
  if (body.testStaffId) {
    if (tenant.testingMode !== 1) return fail(403, "Testing mode is off");
    const row = (await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.id, Number(body.testStaffId)), eq(T.staffUsers.restaurantId, tenant.id), eq(T.staffUsers.active, 1))).limit(1))[0];
    if (!row || row.role === "owner") return fail(404, "Staff member not found");
    clearFailures(key);
    await audit(tenant.id, row.name, "auth.test_entry", "staff_user", row.id, "Testing mode entry (no PIN, no paired device)");
    const sessionToken = await createStaffSession(row.id);
    const { pinHash: _p, passwordHash: _w, ...safe } = row;
    return ok({ staff: safe, token: sessionToken });
  }

  if (body.pin) {
    // Device binding first: no live paired-device credential for THIS
    // tenant, no PIN attempt — rejected and logged, whatever the PIN was.
    // A credential issued by another tenant never counts here.
    const device = await currentPairedDevice();
    if (!device || device.restaurantId !== tenant.id) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      await audit(tenant.id, "unpaired-device", "auth.pin_rejected", "staff_user", null,
        device ? "Paired device belongs to another restaurant" : "PIN attempt from a device that is not paired");
      return fail(403, "This device isn't paired — ask the owner to pair it in Screens");
    }
    // PINs are salted hashes now, so sign-in checks each active staff row
    // of THIS tenant instead of looking the hash up directly. The owner
    // role is excluded: an owner PIN never signs anyone in on the web.
    const pin = String(body.pin);
    const rows = await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.active, 1), eq(T.staffUsers.restaurantId, tenant.id)));
    const row = rows.find((x) => x.role !== "owner" && pinMatches(x.pinHash, pin));
    if (!row) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      return fail(401, "PIN not recognised");
    }
    if (!deviceAllows(device.role, row.role)) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      await audit(tenant.id, device.name, "auth.pin_rejected", "staff_user", row.id,
        `Device paired as ${device.role} cannot unlock a ${row.role} PIN`);
      return fail(403, "This device is paired for a different role — ask the owner to pair it in Screens");
    }
    clearFailures(key);
    await touchDevice(device.id);
    if (isLegacySecret(row.pinHash)) {
      await db.update(T.staffUsers).set({ pinHash: pinHash(pin) }).where(eq(T.staffUsers.id, row.id));
    }
    const sessionToken = await createStaffSession(row.id);
    const { pinHash: _p, passwordHash: _w, ...safe } = row;
    return ok({ staff: safe, token: sessionToken });
  }

  if (body.email && body.password) {
    const pw = String(body.password);
    const rows = await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.email, String(body.email)), eq(T.staffUsers.restaurantId, tenant.id))).limit(1);
    const row = rows[0];
    // Password login is the owner/manager path only (scope §21).
    if (!row || row.active !== 1 || !["owner", "manager"].includes(row.role) || !passwordMatches(row.passwordHash, pw)) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      return fail(401, "Email or password not recognised");
    }
    clearFailures(key);
    if (isLegacySecret(row.passwordHash)) {
      await db.update(T.staffUsers).set({ passwordHash: passwordHash(pw) }).where(eq(T.staffUsers.id, row.id));
    }
    const sessionToken = await createStaffSession(row.id);
    const { pinHash: _p, passwordHash: _w, ...safe } = row;
    return ok({ staff: safe, token: sessionToken });
  }

  return fail(400, "Provide a PIN (paired devices only), or email + password");
}
