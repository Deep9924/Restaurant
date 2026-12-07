import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";

// Public-surface caching, LocalEvents-style (scope §26): a per-tenant
// version (and one marketplace version) stored in the DB, bumped by the
// SAME service write paths that change public output — owner actions,
// staff 86 toggles, marketplace promotion purchases, platform-admin
// listing/suspension changes. No route can forget: the bumps live in the
// action funnels (ownerAction / adminAction), not in route files.
//
// Public payloads (tenant site view, marketplace, suggestions, and the
// menu fragment inside the guest view) are memoized in-process keyed by
// (version, minute bucket). The minute bucket is what makes SCHEDULED
// promotions appear/disappear on time without a manual bump: a promo
// crossing its start/end minute is reflected within one bucket (≤60s).
// Private data (staff, kitchen, POS, owner, order status, bills) is
// never served from this cache and its routes carry no-store.

interface Entry { v: number; bucket: number; exp: number; data: unknown }
const memo = new Map<string, Entry>();

export const minuteBucket = () => Math.floor(Date.now() / 60000);

export async function cacheVersion(key: string): Promise<number> {
  const db = getDb();
  const row = (await db.select().from(T.cacheVersions).where(eq(T.cacheVersions.key, key)).limit(1))[0];
  return row?.version ?? 1;
}

async function bumpKey(key: string) {
  const db = getDb();
  const row = (await db.select().from(T.cacheVersions).where(eq(T.cacheVersions.key, key)).limit(1))[0];
  if (row) await db.update(T.cacheVersions).set({ version: row.version + 1 }).where(eq(T.cacheVersions.key, key));
  else await db.insert(T.cacheVersions).values({ key, version: 2 });
}

export async function cached<T>(key: string, versionKey: string, ttlMs: number, loader: () => Promise<T>): Promise<{ data: T; hit: boolean }> {
  const v = await cacheVersion(versionKey);
  const bucket = minuteBucket();
  const e = memo.get(key);
  if (e && e.v === v && e.bucket === bucket && Date.now() < e.exp) {
    return { data: e.data as T, hit: true };
  }
  const data = await loader();
  memo.set(key, { v, bucket, exp: Date.now() + ttlMs, data });
  return { data, hit: false };
}

/** Every public-affecting write for a tenant funnels through here:
    bump the tenant version AND the marketplace version (tenant data
    feeds marketplace cards/specials), then self-warm the main public
    payloads in the background so the next guest isn't the slow one. */
export async function touchPublic(restaurantId: number) {
  await bumpKey(`tenant:${restaurantId}`);
  await bumpKey("marketplace");
  void warmPublic(restaurantId).catch(() => {});
}

export async function touchMarketplace() {
  await bumpKey("marketplace");
  void warmMarketplace().catch(() => {});
}

async function warmPublic(restaurantId: number) {
  const { menuFull } = await import("@/lib/services/menu");
  const { getWebView } = await import("@/lib/services/web");
  const { marketplaceData } = await import("@/lib/services/marketplace");
  const db = getDb();
  const r = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, restaurantId)).limit(1))[0];
  await menuFull(restaurantId);
  if (r) await getWebView(r);
  await marketplaceData("");
}

async function warmMarketplace() {
  const { marketplaceData } = await import("@/lib/services/marketplace");
  await marketplaceData("");
}
