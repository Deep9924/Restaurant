import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { authenticate, currentStaff } from "@/lib/services/auth";

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    return respond(await authenticate(req, await readBody(req)));
  } catch (e) {
    return serverError("auth POST failed", e);
  }
}
export async function GET() {
  await ensureSeeded();
  const staff = await currentStaff();
  return NextResponse.json({ staff });
}
