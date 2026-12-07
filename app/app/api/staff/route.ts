import { NextRequest, NextResponse } from "next/server";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { requireStaff } from "@/lib/api/guards";
import { getStaffView, staffAction } from "@/lib/services/staff";

export async function GET(req: NextRequest) {
  const g = await requireStaff(); if (g.err) return g.err;
  return NextResponse.json(await getStaffView(g.staff, req.nextUrl.searchParams.get("station")), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  try {
    const g = await requireStaff(); if (g.err) return g.err;
    return respond(await staffAction(g.staff, req, await readBody(req)));
  } catch (e) {
    return serverError("staff POST failed", e);
  }
}
