import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { now } from "@/lib/core";

// Screen pairing: owner adds a screen in Settings → Screens, which issues a
// 6-digit code. On the new device, open /pair, enter the code, and the screen
// is marked paired and sent to its role view.
export async function POST(req: NextRequest) {
  await ensureSeeded();
  const body = await req.json().catch(() => ({}));
  const db = getDb();
  const rows = await db.select().from(T.screens).where(eq(T.screens.code, String(body.code ?? ""))).limit(1);
  if (!rows.length) return NextResponse.json({ error: "Code not recognised" }, { status: 404 });
  const sc = rows[0];
  await db.update(T.screens).set({ status: "paired", lastSeenAt: now() }).where(eq(T.screens.id, sc.id));
  return NextResponse.json({ screen: { id: sc.id, name: sc.name, role: sc.role } });
}
