import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";

export type MenuPromotion = typeof T.menuPromotions.$inferSelect;
type ItemLike = { id: number; categoryId: number; priceCents: number };

// Restaurant-local wall-clock parts for a moment, via Intl — the server's
// own timezone is never trusted for schedules (scope §22).
export function localParts(tz: string, at = Date.now()): { dateStr: string; weekday: number; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", hourCycle: "h23", weekday: "short",
    }).formatToParts(new Date(at));
    const p: Record<string, string> = {};
    for (const part of parts) if (part.type !== "literal") p[part.type] = part.value;
    const wd = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(p.weekday);
    return {
      dateStr: `${p.year}-${p.month}-${p.day}`,
      weekday: wd < 0 ? new Date(at).getDay() : wd,
      minutes: Number(p.hour) * 60 + Number(p.minute),
    };
  } catch {
    const d = new Date(at);
    const pad = (n: number) => String(n).padStart(2, "0");
    return { dateStr: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, weekday: d.getDay(), minutes: d.getHours() * 60 + d.getMinutes() };
  }
}

// Is this promotion live right now, in the restaurant's own timezone?
// Owner switch AND weekday set AND date range AND time window must all pass.
export function promoActiveNow(p: MenuPromotion, tz: string, at = Date.now()): boolean {
  if (p.active !== 1) return false;
  const lp = localParts(tz, at);
  const days = J<number[]>(p.daysJson, []);
  if (days.length > 0 && !days.includes(lp.weekday)) return false;
  if (p.startDate && lp.dateStr < p.startDate) return false;
  if (p.endDate && lp.dateStr > p.endDate) return false;
  if (p.startMin !== null && p.endMin !== null) {
    if (lp.minutes < p.startMin || lp.minutes >= p.endMin) return false;
  }
  return true;
}

export async function activePromotions(restaurant: { id: number; timezone: string }, at = Date.now()): Promise<MenuPromotion[]> {
  const db = getDb();
  const rows = await db.select().from(T.menuPromotions).where(eq(T.menuPromotions.restaurantId, restaurant.id));
  return rows.filter((p) => promoActiveNow(p, restaurant.timezone || "America/Regina", at));
}

export function promoPriceCents(p: MenuPromotion, regularCents: number): number {
  if (p.kind === "price") return Math.max(0, Math.min(p.value, regularCents));
  const pct = Math.max(1, Math.min(90, p.value));
  return Math.round(regularCents * (100 - pct) / 100);
}

// The single best (lowest-price) active promotion for an item — promotions
// never stack. Item-targeted and category-targeted compete on price alone.
export function bestPromoFor(promos: MenuPromotion[], item: ItemLike): { promo: MenuPromotion; priceCents: number } | null {
  let best: { promo: MenuPromotion; priceCents: number } | null = null;
  for (const p of promos) {
    const hits = p.targetType === "item" ? p.itemId === item.id : p.targetType === "category" ? p.categoryId === item.categoryId : false;
    if (!hits) continue;
    const price = promoPriceCents(p, item.priceCents);
    if (price >= item.priceCents) continue;
    if (!best || price < best.priceCents) best = { promo: p, priceCents: price };
  }
  return best;
}
