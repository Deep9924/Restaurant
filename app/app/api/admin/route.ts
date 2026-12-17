import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond, fail } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { adminLogin, adminLogout, adminData, adminAction, currentAdmin } from "@/lib/services/admin";

// Platform admin API (scope §24). Every action except login requires the
// platform session — a tenant staff/owner token is a different cookie on a
// different table and never satisfies this guard.
export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const body = await readBody(req);
    if (body.action === "login") return respond(await adminLogin(req, body));
    if (body.action === "logout") return respond(await adminLogout(req.headers));
    const admin = await currentAdmin(req.headers);
    if (!admin) return respond(fail(401, "Platform sign-in required"));
    if (body.action === "data") return respond(await adminData(admin));
    return respond(await adminAction(admin, body));
  } catch (e) {
    return serverError("admin POST failed", e);
  }
}

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const admin = await currentAdmin(req.headers);
  return NextResponse.json({ admin }, { headers: { "Cache-Control": "no-store" } });
}
