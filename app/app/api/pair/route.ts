import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { now } from "@/lib/core";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/ratelimit";

// Screen pairing: owner adds a screen in Settings → Screens, which issues a
// 6-digit code. On the new device, open /pair, enter the code, and the screen
// is marked paired and sent to its role view. Codes are single-use and
// attempts are throttled — a paired code can never be redeemed twice.
export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const key = `pair:${clientKey(req)}`;
    if (isLocked(key)) {
      return NextResponse.json({ error: "Too many pairing attempts — wait a few minutes" }, { status: 429 });
    }
    const body = await req.json().catch(() => ({}));
    const db = getDb();
    const rows = await db.select().from(T.screens).where(eq(T.screens.code, String(body.code ?? ""))).limit(1);
    if (!rows.length) {
      recordFailure(key, 10, 15 * 60 * 1000, 5 * 60 * 1000);
      return NextResponse.json({ error: "Code not recognised" }, { status: 404 });
    }
    const sc = rows[0];
    if (sc.status !== "pending") {
      recordFailure(key, 10, 15 * 60 * 1000, 5 * 60 * 1000);
      return NextResponse.json({ error: "That code has already been used — ask the owner for a new one" }, { status: 409 });
    }
    clearFailures(key);
    await db.update(T.screens).set({ status: "paired", lastSeenAt: now() }).where(eq(T.screens.id, sc.id));
    return NextResponse.json({ screen: { id: sc.id, name: sc.name, role: sc.role } });
  } catch (e) {
    console.error("pair POST failed", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}
