import { NextRequest } from "next/server";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { requireStaff } from "@/lib/api/guards";
import { reauthenticate } from "@/lib/services/reauth";

export async function POST(req: NextRequest) {
  try { const g = await requireStaff(); if (g.err) return g.err; return respond(await reauthenticate(g.staff, await readBody(req))); }
  catch (e) { return serverError("reauth POST failed", e); }
}
