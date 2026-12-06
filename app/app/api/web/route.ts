import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { getWebView, getWebOrder, webAction } from "@/lib/services/web";

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const orderId = req.nextUrl.searchParams.get("orderId");
  if (orderId) {
    return respond(await getWebOrder(orderId, req.nextUrl.searchParams.get("key") ?? ""));
  }
  return NextResponse.json(await getWebView());
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    return respond(await webAction(req, await readBody(req)));
  } catch (e) {
    return serverError("web POST failed", e);
  }
}
