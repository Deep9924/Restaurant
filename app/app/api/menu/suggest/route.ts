import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { menuSuggest } from "@/lib/services/search";
import { getRestaurant } from "@/lib/services/restaurants";
import { cached } from "@/lib/services/cache";

// Menu suggestions are scoped to ONE restaurant, resolved explicitly:
// ?t=<table QR token> on the guest table page, ?s=<slug> on tenant sites
// and /site/<slug>; otherwise the host-resolved tenant.
export async function GET(req: NextRequest) {
  await ensureSeeded();
  const q = req.nextUrl.searchParams.get("q") ?? "";
  const db = getDb();
  let restaurant: typeof T.restaurants.$inferSelect | null = null;
  const t = req.nextUrl.searchParams.get("t");
  const s = req.nextUrl.searchParams.get("s");
  if (t) {
    const table = (await db.select().from(T.diningTables).where(eq(T.diningTables.qrToken, t)).limit(1))[0];
    if (table) restaurant = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, table.restaurantId)).limit(1))[0] ?? null;
  } else if (s) {
    restaurant = (await db.select().from(T.restaurants).where(eq(T.restaurants.slug, s)).limit(1))[0] ?? null;
  } else {
    restaurant = await getRestaurant();
  }
  if (!restaurant) return NextResponse.json({ suggestions: [] });
  const { data, hit } = await cached(`menusug:${restaurant.id}:${q.trim().toLowerCase()}`, `tenant:${restaurant.id}`, 120000, () => menuSuggest(restaurant!, q));
  return NextResponse.json({ suggestions: data }, { headers: { "X-Cache": hit ? "HIT" : "MISS", "Cache-Control": "public, max-age=30, stale-while-revalidate=120" } });
}
