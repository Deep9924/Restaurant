import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { pinHash, passwordHash, pinMatches, passwordMatches, isLegacySecret } from "@/lib/core";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/ratelimit";
import { createStaffSession, clearStaffSession, currentStaff } from "@/lib/auth";

const FAILS = { max: 10, windowMs: 15 * 60 * 1000, lockMs: 5 * 60 * 1000 };

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await req.json().catch(() => ({}));
    const db = getDb();
    if (body.action === "logout") { await clearStaffSession(); return NextResponse.json({ ok: true }); }

    const key = `auth:${clientKey(req)}`;
    if (isLocked(key)) {
      return NextResponse.json({ error: "Too many sign-in attempts — wait a few minutes and try again" }, { status: 429 });
    }

    if (body.pin) {
      // PINs are salted hashes now, so sign-in checks each active staff row
      // instead of looking the hash up directly.
      const pin = String(body.pin);
      const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.active, 1));
      const row = rows.find((x) => pinMatches(x.pinHash, pin));
      if (!row) {
        recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
        return NextResponse.json({ error: "PIN not recognised" }, { status: 401 });
      }
      clearFailures(key);
      if (isLegacySecret(row.pinHash)) {
        await db.update(T.staffUsers).set({ pinHash: pinHash(pin) }).where(eq(T.staffUsers.id, row.id));
      }
      await createStaffSession(row.id);
      const { pinHash: _p, passwordHash: _w, ...safe } = row;
      return NextResponse.json({ staff: safe });
    }

    if (body.email && body.password) {
      const pw = String(body.password);
      const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.email, String(body.email))).limit(1);
      const row = rows[0];
      if (!row || row.active !== 1 || !passwordMatches(row.passwordHash, pw)) {
        recordFailure(key, FAILS.max, FAILS.windowMs, FAILS.lockMs);
        return NextResponse.json({ error: "Email or password not recognised" }, { status: 401 });
      }
      clearFailures(key);
      if (isLegacySecret(row.passwordHash)) {
        await db.update(T.staffUsers).set({ passwordHash: passwordHash(pw) }).where(eq(T.staffUsers.id, row.id));
      }
      await createStaffSession(row.id);
      const { pinHash: _p, passwordHash: _w, ...safe } = row;
      return NextResponse.json({ staff: safe });
    }

    return NextResponse.json({ error: "Provide a PIN, or email + password" }, { status: 400 });
  } catch (e) {
    console.error("auth POST failed", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
export async function GET() {
  await ensureSeeded();
  const staff = await currentStaff();
  return NextResponse.json({ staff });
}
