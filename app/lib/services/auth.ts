import { cookies } from "next/headers";
import { eq, gt, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { token, pinHash, passwordHash, pinMatches, passwordMatches, isLegacySecret } from "@/lib/core/crypto";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";

export type StaffSafe = Omit<typeof T.staffUsers.$inferSelect, "pinHash" | "passwordHash">;

export async function createStaffSession(staffId: number) {
  const db = getDb();
  const t = token();
  await db.insert(T.authSessions).values({ token: t, staffId, createdAt: now(), expiresAt: now() + 1000 * 60 * 60 * 12 });
  const c = await cookies();
  c.set("tt_staff", t, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return t;
}
export async function currentStaff(): Promise<StaffSafe | null> {
  const c = await cookies();
  const t = c.get("tt_staff")?.value;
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

// Sign-in / sign-out for staff (PIN, or email + password for the owner).
// Rate-limited per client; legacy unsalted hashes are transparently
// re-hashed to scrypt on a successful sign-in.
export async function authenticate(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const db = getDb();
  if (body.action === "logout") { await clearStaffSession(); return ok({ ok: true }); }

  const key = `auth:${clientKey(req)}`;
  if (isLocked(key)) {
    return fail(429, "Too many sign-in attempts — wait a few minutes and try again");
  }

  if (body.pin) {
    // PINs are salted hashes now, so sign-in checks each active staff row
    // instead of looking the hash up directly.
    const pin = String(body.pin);
    const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.active, 1));
    const row = rows.find((x) => pinMatches(x.pinHash, pin));
    if (!row) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      return fail(401, "PIN not recognised");
    }
    clearFailures(key);
    if (isLegacySecret(row.pinHash)) {
      await db.update(T.staffUsers).set({ pinHash: pinHash(pin) }).where(eq(T.staffUsers.id, row.id));
    }
    await createStaffSession(row.id);
    const { pinHash: _p, passwordHash: _w, ...safe } = row;
    return ok({ staff: safe });
  }

  if (body.email && body.password) {
    const pw = String(body.password);
    const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.email, String(body.email))).limit(1);
    const row = rows[0];
    if (!row || row.active !== 1 || !passwordMatches(row.passwordHash, pw)) {
      recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
      return fail(401, "Email or password not recognised");
    }
    clearFailures(key);
    if (isLegacySecret(row.passwordHash)) {
      await db.update(T.staffUsers).set({ passwordHash: passwordHash(pw) }).where(eq(T.staffUsers.id, row.id));
    }
    await createStaffSession(row.id);
    const { pinHash: _p, passwordHash: _w, ...safe } = row;
    return ok({ staff: safe });
  }

  return fail(400, "Provide a PIN, or email + password");
}
