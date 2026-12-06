import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { pinHash, passwordHash } from "@/lib/core";
import { createStaffSession, clearStaffSession, currentStaff } from "@/lib/auth";

export async function POST(req: NextRequest) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const db = getDb();
  if (body.action === "logout") { await clearStaffSession(); return NextResponse.json({ ok: true }); }
  if (body.pin) {
    const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.pinHash, pinHash(String(body.pin)))).limit(1);
    if (!rows.length || rows[0].active !== 1) return NextResponse.json({ error: "PIN not recognised" }, { status: 401 });
    await createStaffSession(rows[0].id);
    const { pinHash: _p, passwordHash: _w, ...safe } = rows[0];
    return NextResponse.json({ staff: safe });
  }
  if (body.email && body.password) {
    const rows = await db.select().from(T.staffUsers).where(eq(T.staffUsers.email, String(body.email))).limit(1);
    if (!rows.length || rows[0].passwordHash !== passwordHash(String(body.password))) {
      return NextResponse.json({ error: "Email or password not recognised" }, { status: 401 });
    }
    await createStaffSession(rows[0].id);
    const { pinHash: _p, passwordHash: _w, ...safe } = rows[0];
    return NextResponse.json({ staff: safe });
  }
  return NextResponse.json({ error: "Provide a PIN, or email + password" }, { status: 400 });
}
export async function GET() {
  await ensureSeeded();
  const staff = await currentStaff();
  return NextResponse.json({ staff });
}
