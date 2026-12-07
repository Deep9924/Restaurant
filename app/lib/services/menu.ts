import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { activePromotions, bestPromoFor } from "@/lib/services/promos";
import { cached } from "@/lib/services/cache";

// The one menu shape every surface reads (guest, website, POS, owner).
// Promotion state is computed HERE, server-side, in the restaurant's
// timezone (scope §22): each item carries its effective price, the winning
// promotion's name, and its live flags — clients never compute schedules
// from their own clocks.
export async function menuFull(restaurantId: number) {
  // Public menu fragment, memoized per (tenant version, minute bucket)
  // — see cache.ts (scope §26). Writes bump the version (instant
  // invalidation); the bucket makes schedule-driven promo changes land
  // within a minute. priceCart never reads this — it prices from the DB.
  const { data } = await cached(`menu:${restaurantId}`, `tenant:${restaurantId}`, 120000, () => buildMenuFull(restaurantId));
  return data;
}

async function buildMenuFull(restaurantId: number) {
  const db = getDb();
  const cats = await db.select().from(T.menuCategories).where(eq(T.menuCategories.restaurantId, restaurantId)).orderBy(T.menuCategories.sortOrder);
  const items = await db.select().from(T.menuItems).where(and(eq(T.menuItems.restaurantId, restaurantId), eq(T.menuItems.active, 1))).orderBy(T.menuItems.sortOrder);
  const groups = await db.select().from(T.modifierGroups);
  const mods = await db.select().from(T.modifiers);
  const r = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, restaurantId)).limit(1))[0];
  const promos = r ? await activePromotions(r) : [];
  const t = Date.now();
  return cats.map((c) => ({
    ...c,
    items: items.filter((i) => i.categoryId === c.id).map((i) => {
      const best = bestPromoFor(promos, i);
      return {
        ...i, allergens: J<string[]>(i.allergens, []), tags: J<string[]>(i.tags, []),
        effectivePriceCents: best ? best.priceCents : i.priceCents,
        promo: best ? { name: best.promo.name } : null,
        isNew: Boolean(i.newUntil && i.newUntil > t),
        modifierGroups: groups.filter((g) => g.itemId === i.id).sort((a, b) => a.sortOrder - b.sortOrder)
          .map((g) => ({ ...g, options: mods.filter((m) => m.groupId === g.id).sort((a, b) => a.sortOrder - b.sortOrder) })),
      };
    }),
  }));
}
