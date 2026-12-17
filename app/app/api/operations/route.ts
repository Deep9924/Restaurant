import { NextRequest, NextResponse } from "next/server";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { requireStaff } from "@/lib/api/guards";
import { operationsAction, operationsView } from "@/lib/services/operations";

export async function GET() {
  const g = await requireStaff(); if (g.err) return g.err;
  return NextResponse.json(await operationsView(g.staff), { headers: { "Cache-Control": "no-store" } });
}
export async function POST(req: NextRequest) {
  try { const g = await requireStaff(); if (g.err) return g.err; return respond(await operationsAction(g.staff, await readBody(req))); }
  catch (e) { return serverError("operations POST failed", e); }
}
