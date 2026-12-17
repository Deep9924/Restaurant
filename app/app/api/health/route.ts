import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";

export async function GET() {
  try {
    const db = getDb();
    const result = await db.run(sql`SELECT 1`);
    return NextResponse.json({ ok: true, service: "tabletap", database: "ok", checkedAt: new Date().toISOString(), result });
  } catch {
    return NextResponse.json({ ok: false, service: "tabletap", database: "error" }, { status: 503 });
  }
}
