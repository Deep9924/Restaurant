import { eq, and, inArray, desc, gte } from "drizzle-orm";
import { getDb, tables as T } from "./db";
import { J, now, calcTax } from "./core";

export async function getRestaurant() {
  const db = getDb();
  const rows = await db.select().from(T.restaurants).limit(1);
  return rows[0];
}

export async function groupMembers(tableId: number) {
  const db = getDb();
  const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, tableId)).limit(1))[0];
  if (!t) return [];
  if (!t.groupId) return [t];
  return db.select().from(T.diningTables).where(eq(T.diningTables.groupId, t.groupId));
}

export async function simpleLabel(tableId: number): Promise<string> {
  const members = await groupMembers(tableId);
  if (members.length <= 1) return `T${members[0]?.label ?? "?"}`;
  const sorted = [...members].sort((a, b) => (a.id === tableId ? -1 : b.id === tableId ? 1 : 0));
  const [p, ...rest] = sorted;
  return `T${p.label} (${rest.map((m) => `+T${m.label}`).join(" ")})`;
}

export interface BillOrder { id: number; guestName: string; status: string; kind: string; subtotalCents: number; taxCents: number; createdAt: number; items: unknown[] }
export async function sessionBill(sessionId: number) {
  const db = getDb();
  const orders = await db.select().from(T.orders)
    .where(and(eq(T.orders.sessionId, sessionId), inArray(T.orders.status, ["in_kitchen", "served", "completed"])))
    .orderBy(T.orders.id);
  let subtotal = 0, tax = 0;
  const perGuest: Record<string, { subtotalCents: number; taxCents: number }> = {};
  const detailed: BillOrder[] = [];
  // One batched items query for the whole bill (was one query per order).
  const allItems = orders.length
    ? await db.select().from(T.orderItems).where(inArray(T.orderItems.orderId, orders.map((o) => o.id)))
    : [];
  const itemsByOrder = new Map<number, typeof allItems>();
  for (const it of allItems) {
    const arr = itemsByOrder.get(it.orderId) ?? [];
    arr.push(it); itemsByOrder.set(it.orderId, arr);
  }
  for (const o of orders) {
    subtotal += o.subtotalCents; tax += o.taxCents;
    const g = perGuest[o.guestName] ?? { subtotalCents: 0, taxCents: 0 };
    g.subtotalCents += o.subtotalCents; g.taxCents += o.taxCents; perGuest[o.guestName] = g;
    detailed.push({ id: o.id, guestName: o.guestName, status: o.status, kind: o.kind, subtotalCents: o.subtotalCents, taxCents: o.taxCents, createdAt: o.createdAt, items: itemsByOrder.get(o.id) ?? [] });
  }
  const pays = await db.select().from(T.payments)
    .where(and(eq(T.payments.sessionId, sessionId), eq(T.payments.status, "succeeded")));
  const paidCents = pays.reduce((a, p) => a + p.amountCents, 0);
  const paidTipCents = pays.reduce((a, p) => a + p.tipCents, 0);
  const shares = await db.select().from(T.paymentShares).where(eq(T.paymentShares.sessionId, sessionId)).orderBy(T.paymentShares.id);
  return {
    orders: detailed, subtotalCents: subtotal, taxCents: tax,
    totalCents: subtotal + tax, paidCents, paidTipCents,
    dueCents: Math.max(0, subtotal + tax - paidCents),
    perGuest, shares, payments: pays,
  };
}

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

export interface CartLine { itemId: number; qty: number; modifierIds: number[]; instructions?: string; allergenNote?: string }
// Prices a cart entirely from the database. Every modifier must belong to a
// group of the item it is attached to (a crafted cart cannot borrow another
// item's cheaper modifiers), duplicate picks are counted once, per-group
// max picks are enforced, and — for untrusted callers — required groups must
// be satisfied. Staff-built POS orders pass enforceRequired=false: the POS
// has no modifier picker and staff are the approver at the counter.
export async function priceCart(restaurantId: number, lines: CartLine[], enforceRequired = true) {
  const db = getDb();
  const priced: { item: typeof T.menuItems.$inferSelect; qty: number; unitCents: number; mods: { name: string; priceDeltaCents: number }[]; instructions: string; allergenNote: string }[] = [];
  for (const line of lines) {
    const item = (await db.select().from(T.menuItems).where(eq(T.menuItems.id, line.itemId)).limit(1))[0];
    if (!item || item.active !== 1) throw new Error("An item is no longer available");
    if (item.is86ed === 1) throw new Error(`${item.name} just sold out — remove it and resubmit`);
    let unit = item.priceCents; const mods: { name: string; priceDeltaCents: number }[] = [];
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
    priced.push({ item, qty: Math.max(1, Math.min(20, line.qty || 1)), unitCents: unit, mods, instructions: line.instructions ?? "", allergenNote: line.allergenNote ?? "" });
  }
  return priced;
}

export async function insertOrder(args: {
  restaurant: typeof T.restaurants.$inferSelect; sessionId: number | null; kind: string; guestName: string;
  deviceId?: string | null; idempotencyKey: string; lines: CartLine[]; flags?: string[]; tableLabel?: string;
  deliveryFeeCents?: number; deliveryProvider?: string | null; deliveryJson?: string; placedByStaffId?: number | null;
  autoApproveBy?: number | null; enforceRequired?: boolean;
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
      status: args.autoApproveBy ? "in_kitchen" : "pending",
      idempotencyKey: args.idempotencyKey, guestName: args.guestName, deviceId: args.deviceId ?? null,
      subtotalCents: subtotal, gstCents: tax.gstCents, pstCents: tax.pstCents, taxCents: tax.taxCents,
      deliveryFeeCents: args.deliveryFeeCents ?? 0, deliveryProvider: args.deliveryProvider ?? null,
      deliveryJson: args.deliveryJson ?? "{}", flagsJson: JSON.stringify(args.flags ?? []),
      tableLabel: args.tableLabel ?? "", placedByStaffId: args.placedByStaffId ?? null,
      createdAt: now(), approvedBy: args.autoApproveBy ?? null, approvedAt: args.autoApproveBy ? now() : null,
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
      isAlcohol: p.item.isAlcohol, status: "queued", course: 1, firedAt: order.status === "in_kitchen" ? (order.approvedAt ?? now()) : null,
    });
  }
  return order;
}

export async function audit(restaurantId: number, actor: string, action: string, entity: string, entityId: number | null, detail = "") {
  const db = getDb();
  await db.insert(T.auditLog).values({ restaurantId, actor, action, entity, entityId, detail, createdAt: now() });
}

export async function openSessionForTable(tableId: number) {
  const db = getDb();
  const rows = await db.select().from(T.tableSessions)
    .where(and(eq(T.tableSessions.tableId, tableId), inArray(T.tableSessions.status, ["open", "paid"])))
    .orderBy(desc(T.tableSessions.id)).limit(1);
  return rows[0] ?? null;
}
