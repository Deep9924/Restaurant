import { eq, and, inArray, desc } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";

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

export async function openSessionForTable(tableId: number) {
  const db = getDb();
  const rows = await db.select().from(T.tableSessions)
    .where(and(eq(T.tableSessions.tableId, tableId), inArray(T.tableSessions.status, ["open", "paid"])))
    .orderBy(desc(T.tableSessions.id)).limit(1);
  return rows[0] ?? null;
}
