import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { now } from "@/lib/core/time";
import { deliverySettingsFor } from "@/lib/services/restaurants";
import { activePromotion } from "@/lib/services/owner";
import { tenantSiteUrl } from "@/lib/services/tenancy";
import { activePromotions, bestPromoFor } from "@/lib/services/promos";

// Platform marketplace (scope §20): the public home of the platform host.
// Only tenants who turned on their listing appear. Featured placements
// (paid promotions in an active window) sort first and fill the Featured
// rail. Search matches restaurant name / cuisine / area — and dishes: a
// dish search shows the restaurants serving it, with prices.

export interface MarketplaceCard {
  slug: string; name: string; tagline: string; cuisine: string; area: string; address: string;
  coverUrl: string; logoUrl: string; primaryColor: string; accentColor: string; themePreset: string;
  featured: boolean; openNow: boolean; hoursLabel: string; deliveryAvailable: boolean;
  sitePath: string; siteUrl: string;
}

function openNowFor(r: typeof T.restaurants.$inferSelect): { openNow: boolean; hoursLabel: string } {
  const h = J<{ open?: string; close?: string }>(r.hoursJson, {});
  if (!h.open || !h.close) return { openNow: true, hoursLabel: "Open now" };
  try {
    const parts = new Intl.DateTimeFormat("en-CA", { timeZone: r.timezone || "America/Regina", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
    const hh = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
    const mm = Number(parts.find((p) => p.type === "minute")?.value ?? 0);
    const cur = hh * 60 + mm;
    const [oh, om] = h.open.split(":").map(Number);
    const [ch, cm] = h.close.split(":").map(Number);
    const open = oh * 60 + om, close = ch * 60 + cm;
    const isOpen = close > open ? cur >= open && cur < close : cur >= open || cur < close;
    const fmt = (t: string) => {
      const [H, M] = t.split(":").map(Number);
      const ap = H >= 12 ? "pm" : "am";
      const h12 = H % 12 === 0 ? 12 : H % 12;
      return M ? `${h12}:${String(M).padStart(2, "0")}${ap}` : `${h12}${ap}`;
    };
    return { openNow: isOpen, hoursLabel: isOpen ? `Open · closes ${fmt(h.close)}` : `Closed · opens ${fmt(h.open)}` };
  } catch {
    return { openNow: true, hoursLabel: "Open now" };
  }
}

async function cardFor(r: typeof T.restaurants.$inferSelect): Promise<MarketplaceCard> {
  const d = deliverySettingsFor(r);
  const promo = await activePromotion(r.id);
  const { openNow, hoursLabel } = openNowFor(r);
  return {
    slug: r.slug, name: r.name, tagline: r.tagline, cuisine: r.cuisine, area: r.area, address: r.address,
    coverUrl: r.coverUrl, logoUrl: r.logoUrl, primaryColor: r.primaryColor, accentColor: r.accentColor,
    themePreset: r.themePreset, featured: Boolean(promo), openNow, hoursLabel,
    deliveryAvailable: Boolean(d.providers?.drive?.on || d.providers?.uber?.on || d.providers?.skip?.on),
    sitePath: `/site/${r.slug}`, siteUrl: tenantSiteUrl(r),
  };
}

export async function marketplaceData(qRaw: string) {
  const { cached } = await import("@/lib/services/cache");
  return cached(`mkt:${qRaw.trim().toLowerCase()}`, "marketplace", 120000, () => buildMarketplaceData(qRaw));
}

async function buildMarketplaceData(qRaw: string) {
  const db = getDb();
  const q = qRaw.trim().toLowerCase();
  const listed = await db.select().from(T.restaurants).where(and(eq(T.restaurants.listed, 1), eq(T.restaurants.status, "active"))).orderBy(T.restaurants.id);
  let cards = await Promise.all(listed.map(cardFor));

  // Dish hits are FLAT dish cards (same card family as the restaurant
  // cards): dish photo, name, price, and the restaurant as the meta line —
  // so search results and browse feel like one site.
  let dishResults: { slug: string; restaurantName: string; name: string; priceCents: number; photoUrl: string }[] = [];
  if (q) {
    const items = await db.select().from(T.menuItems)
      .where(and(eq(T.menuItems.active, 1), eq(T.menuItems.is86ed, 0)));
    const byTenant = new Map<number, { name: string; priceCents: number; photoUrl: string }[]>();
    for (const it of items) {
      if (!it.name.toLowerCase().includes(q)) continue;
      const arr = byTenant.get(it.restaurantId) ?? [];
      arr.push({ name: it.name, priceCents: it.priceCents, photoUrl: it.photoUrl });
      byTenant.set(it.restaurantId, arr);
    }
    const listedIds = new Set(listed.map((r) => r.id));
    dishResults = listed
      .filter((r) => byTenant.has(r.id) && listedIds.has(r.id))
      .flatMap((r) => (byTenant.get(r.id) ?? []).slice(0, 4)
        .map((d) => ({ slug: r.slug, restaurantName: r.name, ...d })))
      .slice(0, 12);

    const dishSlugs = new Set(dishResults.map((d) => d.slug));
    cards = cards.filter((c) =>
      c.name.toLowerCase().includes(q) || c.cuisine.toLowerCase().includes(q) ||
      c.area.toLowerCase().includes(q) || dishSlugs.has(c.slug));
  }
  // Today's specials rail (scope §22): dishes with a promotion live RIGHT
  // NOW (restaurant-local schedule, server-computed) across listed tenants,
  // as flat dish cards — photo, special price with the regular struck
  // through, restaurant as the meta line.
  const specials: { slug: string; restaurantName: string; name: string; priceCents: number; regularPriceCents: number; photoUrl: string; promoName: string }[] = [];
  if (!q) {
    for (const r of listed) {
      const promos = await activePromotions(r);
      if (!promos.length) continue;
      const items = await db.select().from(T.menuItems)
        .where(and(eq(T.menuItems.restaurantId, r.id), eq(T.menuItems.active, 1), eq(T.menuItems.is86ed, 0)));
      for (const i of items) {
        const best = bestPromoFor(promos, i);
        if (best) specials.push({ slug: r.slug, restaurantName: r.name, name: i.name, priceCents: best.priceCents, regularPriceCents: i.priceCents, photoUrl: i.photoUrl, promoName: best.promo.name });
      }
    }
  }

  // Featured first, then the rest in seed order — in both the main grid
  // and (featured only) the rail.
  const featured = cards.filter((c) => c.featured);
  const rest = cards.filter((c) => !c.featured);
  return { featured, restaurants: [...featured, ...rest], dishResults, specials: specials.slice(0, 12), query: qRaw };
}
