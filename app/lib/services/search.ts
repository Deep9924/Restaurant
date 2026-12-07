import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { activePromotions, bestPromoFor } from "@/lib/services/promos";
import { activePromotion } from "@/lib/services/owner";

// Predictive search (scope §23) — the LocalEvents pattern: suggestions
// predict what the visitor MEANT, ranked by likelihood, instead of
// exact-fragment matching. Server-backed and tenant-scoped; the client
// only debounces and renders.

export const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim();

function levenshtein(a: string, b: string): number {
  if (Math.abs(a.length - b.length) > 2) return 99;
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[a.length][b.length];
}

// How likely `text` is what the visitor meant by `q`: prefix > word-prefix
// > substring > one-typo fuzzy > subsequence.
export function matchScore(q: string, text: string): number {
  const t = norm(text);
  if (!q) return 0;
  if (t.startsWith(q)) return 100;
  const words = t.split(" ");
  if (words.some((w) => w.startsWith(q))) return 85;
  if (t.includes(q)) return 65;
  if (q.length >= 4) {
    const maxDist = q.length >= 7 ? 2 : 1;
    if (words.some((w) => Math.abs(w.length - q.length) <= maxDist && levenshtein(q, w) <= maxDist)) return 45;
    if (levenshtein(q, t) <= maxDist) return 40;
  }
  // Subsequence (letters in order) — weakest signal.
  let i = 0;
  for (const ch of t) { if (ch === q[i]) i++; if (i === q.length) return 20; }
  return 0;
}

import type { DishSuggestion } from "@/lib/client/types";
export type { DishSuggestion };

// Menu suggestions for ONE restaurant: today's specials first, then match
// likelihood, then popularity (lifetime order counts), then name. 86'd and
// inactive dishes are never suggested.
export async function menuSuggest(restaurant: typeof T.restaurants.$inferSelect, qRaw: string): Promise<DishSuggestion[]> {
  const q = norm(qRaw);
  if (q.length < 1) return [];
  const db = getDb();
  const items = await db.select().from(T.menuItems)
    .where(and(eq(T.menuItems.restaurantId, restaurant.id), eq(T.menuItems.active, 1), eq(T.menuItems.is86ed, 0)));
  const promos = await activePromotions(restaurant);
  const counts = new Map<number, number>();
  for (const it of items) counts.set(it.id, 0);
  const orderRows = await db.select().from(T.orderItems);
  for (const r of orderRows) if (r.menuItemId && counts.has(r.menuItemId)) counts.set(r.menuItemId, (counts.get(r.menuItemId) ?? 0) + 1);
  return items
    .map((i) => {
      const best = bestPromoFor(promos, i);
      return {
        item: i, score: matchScore(q, i.name), best,
        pop: counts.get(i.id) ?? 0,
      };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) =>
      Number(Boolean(b.best)) - Number(Boolean(a.best)) ||
      b.score - a.score || b.pop - a.pop || a.item.name.localeCompare(b.item.name))
    .slice(0, 8)
    .map((x) => ({
      id: x.item.id, name: x.item.name, photoUrl: x.item.photoUrl,
      priceCents: x.best ? x.best.priceCents : x.item.priceCents,
      regularPriceCents: x.item.priceCents,
      promoName: x.best ? x.best.promo.name : null,
    }));
}

export interface MarketSuggestion {
  type: "restaurant" | "cuisine" | "dish";
  label: string; sublabel: string; slug: string | null; cuisine: string | null;
  photoUrl?: string; priceCents?: number; regularPriceCents?: number;
}

// Marketplace suggestions: mixed restaurants / cuisines / dishes across
// LISTED tenants only. Featured restaurants and on-special dishes get a
// likelihood boost; exact-prefix and popular matches lead.
export async function marketplaceSuggest(qRaw: string): Promise<MarketSuggestion[]> {
  const q = norm(qRaw);
  if (q.length < 1) return [];
  const db = getDb();
  const listed = await db.select().from(T.restaurants).where(and(eq(T.restaurants.listed, 1), eq(T.restaurants.status, "active"))).orderBy(T.restaurants.id);
  const out: (MarketSuggestion & { score: number })[] = [];
  const seenCuisine = new Set<string>();
  for (const r of listed) {
    const promo = await activePromotion(r.id);
    const boost = promo ? 8 : 0;
    const ns = Math.max(matchScore(q, r.name), matchScore(q, r.area));
    if (ns > 0) out.push({ type: "restaurant", label: r.name, sublabel: `${r.cuisine}${r.area ? ` · ${r.area}` : ""}`, slug: r.slug, cuisine: null, photoUrl: r.coverUrl, score: ns + boost });
    const cs = matchScore(q, r.cuisine);
    if (cs > 0 && r.cuisine && !seenCuisine.has(norm(r.cuisine))) {
      seenCuisine.add(norm(r.cuisine));
      out.push({ type: "cuisine", label: r.cuisine, sublabel: "Cuisine", slug: null, cuisine: r.cuisine, score: cs });
    }
    const promos = await activePromotions(r);
    const items = await db.select().from(T.menuItems)
      .where(and(eq(T.menuItems.restaurantId, r.id), eq(T.menuItems.active, 1), eq(T.menuItems.is86ed, 0)));
    for (const i of items) {
      const ds = matchScore(q, i.name);
      if (ds <= 0) continue;
      const best = bestPromoFor(promos, i);
      out.push({
        type: "dish", label: i.name, sublabel: r.name, slug: r.slug, cuisine: null,
        photoUrl: i.photoUrl, priceCents: best ? best.priceCents : i.priceCents, regularPriceCents: i.priceCents,
        score: ds + (best ? 8 : 0),
      });
    }
  }
  return out.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label))
    .slice(0, 8)
    .map(({ score: _s, ...rest }) => rest);
}
