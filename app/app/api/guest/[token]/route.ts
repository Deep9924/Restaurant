import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { getGuestView, guestAction } from "@/lib/services/guest";

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  await ensureSeeded();
  const { token } = await params;
  const deviceId = req.nextUrl.searchParams.get("deviceId") ?? "";
  return respond(await getGuestView(token, deviceId));
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    await ensureSeeded();
    const { token } = await params;
    return respond(await guestAction(token, await readBody(req)));
  } catch (e) {
    return serverError("guest POST failed", e);
  }
}
