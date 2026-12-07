import { NextRequest, NextResponse } from "next/server";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { requireOwner } from "@/lib/api/guards";
import { getOwnerView, ownerAction } from "@/lib/services/owner";

export async function GET() {
  const g = await requireOwner(); if (g.err) return g.err;
  return NextResponse.json(await getOwnerView(g.staff), { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: NextRequest) {
  try {
    const g = await requireOwner(); if (g.err) return g.err;
    return respond(await ownerAction(g.staff, await readBody(req)));
  } catch (e) {
    return serverError("owner POST failed", e);
  }
}
