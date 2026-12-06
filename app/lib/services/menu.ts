import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";

export async function menuFull(restaurantId: number) {
  const db = getDb();
  const cats = await db.select().from(T.menuCategories).where(eq(T.menuCategories.restaurantId, restaurantId)).orderBy(T.menuCategories.sortOrder);
  const items = await db.select().from(T.menuItems).where(and(eq(T.menuItems.restaurantId, restaurantId), eq(T.menuItems.active, 1))).orderBy(T.menuItems.sortOrder);
  const groups = await db.select().from(T.modifierGroups);
  const mods = await db.select().from(T.modifiers);
  return cats.map((c) => ({
    ...c,
    items: items.filter((i) => i.categoryId === c.id).map((i) => ({
      ...i, allergens: J<string[]>(i.allergens, []), tags: J<string[]>(i.tags, []),
      modifierGroups: groups.filter((g) => g.itemId === i.id).sort((a, b) => a.sortOrder - b.sortOrder)
        .map((g) => ({ ...g, options: mods.filter((m) => m.groupId === g.id).sort((a, b) => a.sortOrder - b.sortOrder) })),
    })),
  }));
}
