import { eq, inArray } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { now } from "@/lib/core/time";
import { calcTax } from "@/lib/core/tax";
import { activePromotions, bestPromoFor } from "@/lib/services/promos";

export interface CartLine { itemId: number; qty: number; modifierIds: number[]; instructions?: string; allergenNote?: string; course?: number }
// Prices a cart entirely from the database. Every modifier must belong to a
// group of the item it is attached to (a crafted cart cannot borrow another
// item's cheaper modifiers), duplicate picks are counted once, per-group
// max picks are enforced, and — for untrusted callers — required groups must
// be satisfied. Staff-built POS orders pass enforceRequired=false: the POS
// has no modifier picker and staff are the approver at the counter.
export async function priceCart(restaurantId: number, lines: CartLine[], enforceRequired = true) {
  const db = getDb();
  // Scheduled promotions (scope §22) are priced here, server-side, in the
  // restaurant's timezone — the same computation menuFull shows the guest,
  // so the card price and the charged price can never drift apart. A
  // promotion discounts the dish's base price; modifier picks are added
  // after, undiscounted.
  const rRow = (await db.select().from(T.restaurants).where(eq(T.restaurants.id, restaurantId)).limit(1))[0];
  const promos = rRow ? await activePromotions(rRow) : [];
  const priced: { item: typeof T.menuItems.$inferSelect; qty: number; unitCents: number; mods: { name: string; priceDeltaCents: number }[]; instructions: string; allergenNote: string; course: number }[] = [];
  for (const line of lines) {
    const item = (await db.select().from(T.menuItems).where(eq(T.menuItems.id, line.itemId)).limit(1))[0];
    if (!item || item.active !== 1) throw new Error("An item is no longer available");
    // Tenant isolation (scope §20): a cart priced for one restaurant can
    // never contain another restaurant's items, even by guessing ids.
    if (item.restaurantId !== restaurantId) throw new Error("An item is no longer available");
    if (item.is86ed === 1) throw new Error(`${item.name} just sold out — remove it and resubmit`);
    const course = Number.isInteger(line.course) && Number(line.course) >= 1 && Number(line.course) <= 10 ? Number(line.course) : 1;
    const best = bestPromoFor(promos, item);
    let unit = best ? best.priceCents : item.priceCents; const mods: { name: string; priceDeltaCents: number }[] = [];
    const wanted = [...new Set((line.modifierIds ?? []).map(Number).filter((n) => Number.isFinite(n)))];
    if (wanted.length || enforceRequired) {
      const groups = await db.select().from(T.modifierGroups).where(eq(T.modifierGroups.itemId, item.id));
      const picksByGroup = new Map<number, number>();
      if (wanted.length) {
        const rows = await db.select().from(T.modifiers).where(inArray(T.modifiers.id, wanted));
        const byId = new Map(rows.map((m) => [m.id, m]));
        for (const id of wanted) {
          const m = byId.get(id);
          if (!m) throw new Error("A chosen option is no longer available");
          const grp = groups.find((g) => g.id === m.groupId);
          if (!grp) throw new Error("A chosen option doesn't belong to that item");
          picksByGroup.set(grp.id, (picksByGroup.get(grp.id) ?? 0) + 1);
          unit += m.priceDeltaCents; mods.push({ name: m.name, priceDeltaCents: m.priceDeltaCents });
        }
      }
      for (const g of groups) {
        const picks = picksByGroup.get(g.id) ?? 0;
        if (g.maxPicks > 0 && picks > g.maxPicks) throw new Error(`Too many picks for "${g.name}"`);
        const minRequired = Math.max(g.minPicks || 0, g.required === 1 ? 1 : 0);
        if (enforceRequired && picks < minRequired) throw new Error(`"${g.name}" is required for ${item.name}`);
      }
    }
    priced.push({ item, qty: Math.max(1, Math.min(20, line.qty || 1)), unitCents: unit, mods, instructions: line.instructions ?? "", allergenNote: line.allergenNote ?? "", course: Number.isInteger(line.course) && Number(line.course) >= 1 && Number(line.course) <= 10 ? Number(line.course) : 1 });
  }
  return priced;
}

export async function insertOrder(args: {
  restaurant: typeof T.restaurants.$inferSelect; sessionId: number | null; kind: string; guestName: string;
  deviceId?: string | null; idempotencyKey: string; lines: CartLine[]; flags?: string[]; tableLabel?: string;
  deliveryFeeCents?: number; courierCostCents?: number; deliveryProvider?: string | null; deliveryJson?: string; placedByStaffId?: number | null;
  autoApproveBy?: number | null; autoAccept?: boolean; enforceRequired?: boolean;
  /** Website orders are pay-first: they are created in `awaiting_payment`,
      a state no kitchen board or approval list reads. The caller promotes
      the order only after its payment succeeds. */
  awaitingPayment?: boolean;
}) {
  const db = getDb();
  const existing = await db.select().from(T.orders).where(eq(T.orders.idempotencyKey, args.idempotencyKey)).limit(1);
  if (existing.length) return existing[0];
  const priced = await priceCart(args.restaurant.id, args.lines, args.enforceRequired ?? true);
  const taxLines = priced.map((p) => ({ amountCents: p.unitCents * p.qty, isAlcohol: p.item.isAlcohol === 1 }));
  const subtotal = taxLines.reduce((a, l) => a + l.amountCents, 0);
  const tax = calcTax(taxLines, args.restaurant.gstBps, args.restaurant.pstBps, args.restaurant.liquorBps);
  let order: typeof T.orders.$inferSelect;
  try {
    [order] = await db.insert(T.orders).values({
      restaurantId: args.restaurant.id, sessionId: args.sessionId, kind: args.kind,
      // awaitingPayment (website orders) parks the order where neither the
      // kitchen nor staff approvals can see it until it is paid. Otherwise:
      // autoAccept (orderReviewMode=auto) fires the order straight to the
      // kitchen with no approver; autoApproveBy is a staff member approving
      // (POS/manual orders). Otherwise the order waits as pending.
      status: args.awaitingPayment ? "awaiting_payment" : args.autoApproveBy || args.autoAccept ? "in_kitchen" : "pending",
      idempotencyKey: args.idempotencyKey, guestName: args.guestName, deviceId: args.deviceId ?? null,
      subtotalCents: subtotal, gstCents: tax.gstCents, pstCents: tax.pstCents, taxCents: tax.taxCents,
      deliveryFeeCents: args.deliveryFeeCents ?? 0, courierCostCents: args.courierCostCents ?? 0, deliveryProvider: args.deliveryProvider ?? null,
      deliveryJson: args.deliveryJson ?? "{}", flagsJson: JSON.stringify(args.flags ?? []),
      tableLabel: args.tableLabel ?? "", placedByStaffId: args.placedByStaffId ?? null,
      createdAt: now(), approvedBy: args.autoApproveBy ?? null, approvedAt: !args.awaitingPayment && (args.autoApproveBy || args.autoAccept) ? now() : null,
    }).returning();
  } catch (e) {
    // Concurrent double-submit: the unique idempotency key lost the race.
    // Return the order that won instead of surfacing a raw constraint error.
    const again = await db.select().from(T.orders).where(eq(T.orders.idempotencyKey, args.idempotencyKey)).limit(1);
    if (again.length) return again[0];
    throw e;
  }
  for (const p of priced) {
    await db.insert(T.orderItems).values({
      orderId: order.id, menuItemId: p.item.id, nameSnapshot: p.item.name,
      priceSnapshotCents: p.unitCents, qty: p.qty, modifiersJson: JSON.stringify(p.mods),
      instructions: p.instructions, allergenNote: p.allergenNote, stationId: p.item.stationId,
      isAlcohol: p.item.isAlcohol, status: "queued", course: p.course, firedAt: order.status === "in_kitchen" ? (order.approvedAt ?? now()) : null,
    });
  }
  return order;
}
