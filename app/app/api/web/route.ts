import { NextRequest, NextResponse } from "next/server";
import { ensureSeeded } from "@/lib/db/client";
import { readBody } from "@/lib/api/request";
import { respond } from "@/lib/api/respond";
import { serverError } from "@/lib/api/errors";
import { getWebView, getWebOrder, webAction } from "@/lib/services/web";
import { resolveTenant, restaurantBySlug } from "@/lib/services/tenancy";
import type * as T from "@/lib/db/schema";

type RestaurantRow = typeof T.restaurants.$inferSelect;

/** Which tenant a website-ordering request belongs to (scope §20):
    an explicit `?tenant=<slug>` is honoured on the platform host (the
    /site/<slug> and /embed/<slug> pages use it); on a tenant host the
    Host wins and the parameter is ignored, so one tenant's site can
    never be steered into another tenant by a query string. */
async function tenantFor(req: NextRequest): Promise<{ r?: RestaurantRow; tenantId?: number }> {
  const res = await resolveTenant();
  if (res.via !== "platform" && res.tenant) return { r: res.tenant, tenantId: res.tenant.id };
  const slug = req.nextUrl.searchParams.get("tenant");
  if (slug) {
    const row = await restaurantBySlug(slug);
    if (row) return { r: row, tenantId: row.id };
  }
  return {};
}

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const { r, tenantId } = await tenantFor(req);
  const orderId = req.nextUrl.searchParams.get("orderId");
  if (orderId) {
    return respond(await getWebOrder(orderId, req.nextUrl.searchParams.get("key") ?? "", tenantId));
  }
  const { data, hit } = await getWebView(r);
  return NextResponse.json(data, { headers: { "X-Cache": hit ? "HIT" : "MISS", "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
}

export async function POST(req: NextRequest) {
  try {
    await ensureSeeded();
    const { r } = await tenantFor(req);
    return respond(await webAction(req, await readBody(req), r));
  } catch (e) {
    return serverError("web POST failed", e);
  }
}
