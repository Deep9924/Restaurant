import { cookies } from "next/headers";
import { eq, gt, and } from "drizzle-orm";
import { getDb, tables } from "./db";
import { now, token } from "./core";

export async function createStaffSession(staffId: number) {
  const db = getDb();
  const t = token();
  await db.insert(tables.authSessions).values({ token: t, staffId, createdAt: now(), expiresAt: now() + 1000 * 60 * 60 * 12 });
  const c = await cookies();
  c.set("tt_staff", t, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 60 * 60 * 12 });
  return t;
}
export async function currentStaff() {
  const c = await cookies();
  const t = c.get("tt_staff")?.value;
  if (!t) return null;
  const db = getDb();
  const rows = await db.select().from(tables.authSessions)
    .where(and(eq(tables.authSessions.token, t), gt(tables.authSessions.expiresAt, now()))).limit(1);
  if (!rows.length) return null;
  const staff = await db.select().from(tables.staffUsers).where(eq(tables.staffUsers.id, rows[0].staffId)).limit(1);
  if (!staff.length || staff[0].active !== 1) return null;
  const { pinHash: _p, passwordHash: _w, ...safe } = staff[0];
  return safe;
}
export async function clearStaffSession() {
  const c = await cookies();
  const t = c.get("tt_staff")?.value;
  if (t) { const db = getDb(); await db.delete(tables.authSessions).where(eq(tables.authSessions.token, t)); }
  c.delete("tt_staff");
}
