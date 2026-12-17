import { eq, and, inArray, desc, isNull, isNotNull, sql } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { now } from "@/lib/core/time";
import { pinMatches, token, sha } from "@/lib/core/crypto";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { safeMessage } from "@/lib/api/errors";
import { restaurantById } from "@/lib/services/restaurants";
import { menuFull } from "@/lib/services/menu";
import { insertOrder } from "@/lib/services/orders";
import { sessionBill, simpleLabel, groupMembers } from "@/lib/services/sessions";
import { audit } from "@/lib/services/audit";
import { currentPairedDevice } from "@/lib/services/devices";
import type { StaffSafe } from "@/lib/services/auth";

export async function getStaffView(staff: StaffSafe, stationFilter: string | null) {
  // Tenant comes from the signed-in staff member, never from the Host —
  // a staff login sees exactly their own restaurant's floor (scope §20).
  const r = await restaurantById(staff.restaurantId);
  const db = getDb();
  const currentTimeEntry = (await db.select().from(T.timeEntries).where(and(eq(T.timeEntries.restaurantId, r.id), eq(T.timeEntries.staffId, staff.id), isNull(T.timeEntries.clockOutAt))).orderBy(desc(T.timeEntries.id)).limit(1))[0] ?? null;
  const upcomingShifts = await db.select().from(T.shifts).where(and(eq(T.shifts.restaurantId, r.id), eq(T.shifts.staffId, staff.id), eq(T.shifts.status, "scheduled"))).orderBy(T.shifts.startsAt).limit(10);
  const tables = await db.select().from(T.diningTables).where(eq(T.diningTables.restaurantId, r.id)).orderBy(T.diningTables.id);
  const floor = [];
  const seenGroups = new Set<number>();
  for (const t of tables) {
    if (t.groupId) {
      if (seenGroups.has(t.groupId)) continue;
      seenGroups.add(t.groupId);
    }
    let sessTableId = t.id;
    if (t.groupId) {
      const grp = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, t.groupId)).limit(1))[0];
      if (grp) sessTableId = grp.primaryTableId;
    }
    const session = (await db.select().from(T.tableSessions)
      .where(and(eq(T.tableSessions.tableId, sessTableId), inArray(T.tableSessions.status, ["open", "paid"])))
      .orderBy(desc(T.tableSessions.id)).limit(1))[0] ?? null;
    const members = await groupMembers(sessTableId);
    let pendingCount = 0, openCallCount = 0, dueCents = 0, status = "empty";
    let sessionShares: typeof T.paymentShares.$inferSelect[] = [];
    if (session) {
      const pend = await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), eq(T.orders.status, "pending")));
      pendingCount = pend.length;
      const calls = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), inArray(T.waiterCalls.status, ["open", "acknowledged"])));
      openCallCount = calls.length;
      const bill = await sessionBill(session.id);
      dueCents = bill.dueCents;
      sessionShares = bill.shares;
      status = session.status === "paid" ? "paid" : pendingCount ? "waiting_approval" : dueCents > 0 ? "open_balance" : "ordering";
      if (openCallCount) status = "help";
    }
    const primaryRow = members.find((m) => m.id === sessTableId) ?? t;
    floor.push({
      primaryTableId: sessTableId,
      label: await simpleLabel(sessTableId),
      layout: { posX: primaryRow.posX, posY: primaryRow.posY, shape: primaryRow.shape },
      members: members.map((m) => ({ id: m.id, label: m.label, seats: m.seats, section: m.section, needsClearing: m.needsClearing })),
      section: t.section, status, sessionId: session?.id ?? null,
      sessionStatus: session?.status ?? null, pendingCount, openCallCount, dueCents,
      needsClearing: members.some((m) => m.needsClearing === 1),
      openedAt: session?.openedAt ?? null,
      shares: sessionShares,
    });
  }
  // Staff-only courier detail for website delivery orders: which courier
  // won the routing and its tracking token. Guests never see this.
  const courierOf = (o: typeof T.orders.$inferSelect) => {
    if (o.kind !== "web-delivery") return null;
    const dj = J<Record<string, unknown>>(o.deliveryJson, {});
    return {
      label: (dj.chosenLabel as string) ?? o.deliveryProvider ?? null,
      status: (dj.courierStatus as string) ?? null,
      trackingToken: (dj.trackingToken as string) ?? null,
      etaMin: (dj.etaMin as number) ?? null,
    };
  };
  const pendingOrdersRaw = await db.select().from(T.orders).where(and(eq(T.orders.status, "pending"), eq(T.orders.restaurantId, r.id))).orderBy(T.orders.id);
  const pendingOrders = [];
  for (const o of pendingOrdersRaw) {
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    pendingOrders.push({ ...o, flags: J<string[]>(o.flagsJson, []), courier: courierOf(o), items: items.map((i) => ({ ...i, modifiers: J(i.modifiersJson, []) })) });
  }
  const callsRaw = await db.select().from(T.waiterCalls).where(and(inArray(T.waiterCalls.status, ["open", "acknowledged"]), eq(T.waiterCalls.restaurantId, r.id))).orderBy(T.waiterCalls.id);
  // KDS: approved orders' items, grouped by station
  const activeOrders = await db.select().from(T.orders).where(and(inArray(T.orders.status, ["in_kitchen", "served"]), eq(T.orders.restaurantId, r.id))).orderBy(T.orders.id);
  const kds = [];
  for (const o of activeOrders) {
    let items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    items = items.filter((i) => i.firedAt !== null);
    if (stationFilter) items = items.filter((i) => String(i.stationId) === stationFilter);
    if (!items.length) continue;
    kds.push({ orderId: o.id, kind: o.kind, tableLabel: o.tableLabel, guestName: o.guestName, status: o.status, createdAt: o.createdAt, approvedAt: o.approvedAt, courier: courierOf(o), items: items.map((i) => ({ ...i, modifiers: J(i.modifiersJson, []) })) });
  }
  const stations = await db.select().from(T.stations).where(eq(T.stations.restaurantId, r.id)).orderBy(T.stations.sortOrder);
  const pendingCash = await db.select().from(T.payments).where(and(eq(T.payments.status, "pending_cash"), eq(T.payments.restaurantId, r.id)));
  // Website orders that have not been paid yet. They are listed here —
  // clearly marked unpaid — so staff can see abandoned checkouts, but they
  // are NOT kitchen tickets and NOT approval items: the queries above only
  // read `pending` (approvals) and `in_kitchen`/`served` (KDS), and
  // approve/reject both require `pending`, so an unpaid order cannot be
  // cooked or approved from this list. Whitelisted fields only: no device
  // ids, no delivery street address, no raw rows.
  const awaitingRaw = await db.select().from(T.orders).where(and(eq(T.orders.status, "awaiting_payment"), eq(T.orders.restaurantId, r.id))).orderBy(T.orders.id);
  const awaitingPayment = [];
  for (const o of awaitingRaw) {
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    awaitingPayment.push({
      id: o.id, kind: o.kind, guestName: o.guestName, tableLabel: o.tableLabel, createdAt: o.createdAt,
      totalCents: o.subtotalCents + o.taxCents + o.deliveryFeeCents,
      items: items.map((i) => ({ nameSnapshot: i.nameSnapshot, qty: i.qty })),
    });
  }
  return {
    staff: { id: staff.id, name: staff.name, role: staff.role },
    currentTimeEntry, upcomingShifts,
    testingMode: r.testingMode === 1,
    restaurant: { name: r.name, primaryColor: r.primaryColor, accentColor: r.accentColor },
    floor, pendingOrders, calls: callsRaw, kds, stations, pendingCash, awaitingPayment,
    menu: await menuFull(r.id),
  };
}

// Role matrix (scope §6): kitchen screens may only bump items; closing a
// session, confirming cash, and moving money/tables around needs a manager
// or the owner; write-offs additionally re-check a manager PIN (below).
const MANAGER_ACTIONS = new Set(["closeSession", "confirmCash", "combine", "separate", "moveSession", "swapSessions", "blockDevice", "posRefund"]);
const KITCHEN_ACTIONS = new Set(["bumpItem", "fireCourse"]);
const POS_ACTIONS = new Set(["posPay", "posSplitPay"]);

export async function staffAction(staff: StaffSafe, req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const r = await restaurantById(staff.restaurantId);
  const db = getDb();
  // Tenant isolation for actions (scope §20): every id a client sends is
  // checked against the staff member's own restaurant before it is acted
  // on. A foreign id reads as "not found" — its existence is not leaked.
  const ownSession = async (id: number) => {
    const s = (await db.select().from(T.tableSessions).where(eq(T.tableSessions.id, id)).limit(1))[0];
    return s && s.restaurantId === r.id ? s : null;
  };
  const ownOrder = async (id: number) => {
    const o = (await db.select().from(T.orders).where(eq(T.orders.id, id)).limit(1))[0];
    return o && o.restaurantId === r.id ? o : null;
  };
  const ownTable = async (id: number) => {
    const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, id)).limit(1))[0];
    return t && t.restaurantId === r.id ? t : null;
  };
  const action = String(body.action ?? "");
  const actor = `${staff.name} (${staff.role})`;
  const needManager = () => ["manager", "owner"].includes(staff.role);
  if (staff.role === "kitchen" && !KITCHEN_ACTIONS.has(action)) {
    return fail(403, "Kitchen screens can only mark items done");
  }
  if (MANAGER_ACTIONS.has(action) && !needManager()) {
    return fail(403, "Manager or owner only");
  }
  if (POS_ACTIONS.has(action) && !["pos", "manager", "owner"].includes(staff.role)) {
    return fail(403, "POS, manager, or owner access required");
  }

  if (action === "saveLayout") {
    const device = await currentPairedDevice(req.headers);
    if (!device || !device.screenId || device.restaurantId !== r.id) return fail(403, "This workstation is not paired");
    if (!Array.isArray(body.moduleOrder)) return fail(400, "Module order must be an array");
    const ids = [...new Set(body.moduleOrder.filter((value): value is string => typeof value === "string"))].slice(0, 20);
    if (ids.some((id) => !/^[a-z][a-z0-9-]*$/.test(id))) return fail(400, "Invalid module order");
    await db.update(T.screens).set({ moduleOrderJson: JSON.stringify(ids) }).where(and(eq(T.screens.id, device.screenId), eq(T.screens.restaurantId, r.id)));
    await audit(r.id, actor, "screen.layout_save", "screen", device.screenId, ids.join(","));
    return ok({ ok: true, moduleOrder: ids });
  }

  if (action === "clockIn") {
    const existing = (await db.select().from(T.timeEntries).where(and(eq(T.timeEntries.restaurantId, r.id), eq(T.timeEntries.staffId, staff.id), isNull(T.timeEntries.clockOutAt))).limit(1))[0];
    if (existing) return ok({ timeEntry: existing, alreadyClockedIn: true });
    const shiftId = body.shiftId ? Number(body.shiftId) : null;
    if (shiftId) {
      const shift = (await db.select().from(T.shifts).where(and(eq(T.shifts.id, shiftId), eq(T.shifts.restaurantId, r.id), eq(T.shifts.staffId, staff.id))).limit(1))[0];
      if (!shift || shift.status !== "scheduled") return fail(400, "That shift is not available");
    }
    const [entry] = await db.insert(T.timeEntries).values({ restaurantId: r.id, staffId: staff.id, shiftId, clockInAt: now(), note: String(body.note ?? "") }).returning();
    await audit(r.id, actor, "time.clock_in", "time_entry", entry.id, shiftId ? `shift ${shiftId}` : "unscheduled");
    return ok({ timeEntry: entry });
  }
  if (action === "clockOut") {
    const entry = (await db.select().from(T.timeEntries).where(and(eq(T.timeEntries.restaurantId, r.id), eq(T.timeEntries.staffId, staff.id), isNull(T.timeEntries.clockOutAt))).orderBy(desc(T.timeEntries.id)).limit(1))[0];
    if (!entry) return ok({ ok: true, alreadyClockedOut: true });
    const clockOutAt = now();
    await db.update(T.timeEntries).set({ clockOutAt }).where(eq(T.timeEntries.id, entry.id));
    await audit(r.id, actor, "time.clock_out", "time_entry", entry.id, `${clockOutAt - entry.clockInAt}ms`);
    return ok({ ok: true, timeEntry: { ...entry, clockOutAt } });
  }

  if (action === "openSession") {
    const tableId = Number(body.tableId);
    if (!(await ownTable(tableId))) return fail(404, "Table not found");
    const members = await groupMembers(tableId);
    const primaryId = members.length ? (await (async () => {
      const t0 = members[0];
      if (t0.groupId) { const grp = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, t0.groupId)).limit(1))[0]; return grp?.primaryTableId ?? tableId; }
      return tableId;
    })()) : tableId;
    const existing = await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, primaryId), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1);
    if (existing.length) return fail(400, "That table already has an open session");
    const label = await simpleLabel(primaryId);
    const [sess] = await db.insert(T.tableSessions).values({
      restaurantId: r.id, tableId: primaryId, status: "open", openedBy: staff.id, openedAt: now(),
      expiresAt: now() + 3 * 3600 * 1000, guestCount: Number(body.guestCount ?? 0), snapshotLabel: label,
    }).returning();
    for (const m of members) await db.update(T.diningTables).set({ needsClearing: 0 }).where(eq(T.diningTables.id, m.id));
    await audit(r.id, actor, "session.open", "table_session", sess.id, label);
    return ok({ session: sess });
  }

  if (action === "closeSession") {
    const sessionId = Number(body.sessionId);
    const session = await ownSession(sessionId);
    if (!session) return fail(404, "Session not found");
    const bill = await sessionBill(sessionId);
    const openShares = bill.shares.filter((s) => s.status === "open");
    if (bill.dueCents > 0 || openShares.length) {
      return fail(400, `Session has an open balance of $${((bill.dueCents) / 100).toFixed(2)}${openShares.length ? " and unpaid shares" : ""} — resolve it before closing`);
    }
    await db.update(T.tableSessions).set({ status: "closed", closedAt: now() }).where(eq(T.tableSessions.id, sessionId));
    const members = await groupMembers(session.tableId);
    for (const m of members) await db.update(T.diningTables).set({ needsClearing: 1 }).where(eq(T.diningTables.id, m.id));
    if (session.tableId && members.length > 1 && !body.keepCombined) {
      const gid = members[0].groupId;
      if (gid) {
        await db.update(T.diningTables).set({ groupId: null }).where(eq(T.diningTables.groupId, gid));
        await db.delete(T.tableGroups).where(eq(T.tableGroups.id, gid));
      }
    }
    await audit(r.id, actor, "session.close", "table_session", sessionId, session.snapshotLabel);
    return ok({ ok: true });
  }

  if (action === "clearTable") {
    if (!(await ownTable(Number(body.tableId)))) return fail(404, "Table not found");
    await db.update(T.diningTables).set({ needsClearing: 0 }).where(eq(T.diningTables.id, Number(body.tableId)));
    return ok({ ok: true });
  }

  if (action === "approveOrder" || action === "rejectOrder") {
    const orderId = Number(body.orderId);
    const order = await ownOrder(orderId);
    if (!order || order.status !== "pending") return fail(400, "Order is not pending");
    if (action === "approveOrder") {
      const firedAt = now();
      await db.update(T.orders).set({ status: "in_kitchen", approvedBy: staff.id, approvedAt: firedAt }).where(eq(T.orders.id, orderId));
      await db.update(T.orderItems).set({ firedAt }).where(and(eq(T.orderItems.orderId, orderId), eq(T.orderItems.course, 1)));
      // website delivery: simulated courier dispatch once food is ready happens at bump-all-done
      await audit(r.id, actor, "order.approve", "order", orderId, order.tableLabel);
    } else {
      await db.update(T.orders).set({ status: "rejected" }).where(eq(T.orders.id, orderId));
      await audit(r.id, actor, "order.reject", "order", orderId, String(body.reason ?? ""));
      // Website orders are charged on submit (simulated). Rejecting one must
      // not leave the guest charged for food that will never be made.
      if (order.kind.startsWith("web-")) {
        const pays = await db.select().from(T.payments)
          .where(and(eq(T.payments.orderId, orderId), eq(T.payments.status, "succeeded")));
        for (const p of pays) {
          await db.update(T.payments).set({ status: "refunded" }).where(eq(T.payments.id, p.id));
          await audit(r.id, actor, "payment.refund_auto", "payment", p.id, `web order ${orderId} rejected`);
        }
      }
    }
    return ok({ ok: true });
  }

  if (action === "fireCourse") {
    const orderId = Number(body.orderId);
    const course = Number(body.course);
    const order = await ownOrder(orderId);
    if (!order || order.status !== "in_kitchen") return fail(400, "That order is not in the kitchen");
    if (!Number.isInteger(course) || course < 1 || course > 10) return fail(400, "Course must be between 1 and 10");
    const pending = await db.select().from(T.orderItems).where(and(eq(T.orderItems.orderId, orderId), eq(T.orderItems.course, course), eq(T.orderItems.status, "queued"), isNull(T.orderItems.firedAt)));
    if (!pending.length) {
      const existing = await db.select().from(T.orderItems).where(and(eq(T.orderItems.orderId, orderId), eq(T.orderItems.course, course)));
      if (existing.length && existing.every((item) => item.firedAt !== null)) return ok({ ok: true, orderId, course, alreadyFired: true, itemCount: existing.length });
      return fail(400, "That course has no fireable items");
    }
    const firedAt = now();
    await db.update(T.orderItems).set({ firedAt }).where(and(eq(T.orderItems.orderId, orderId), eq(T.orderItems.course, course), eq(T.orderItems.status, "queued")));
    await audit(r.id, actor, "order.course_fire", "order", orderId, `course ${course}`);
    return ok({ ok: true, orderId, course, firedAt, itemCount: pending.length });
  }

  if (action === "voidOrder") {
    // Auto-review mode sends orders straight to the kitchen; voiding is the
    // staff escape hatch before the food is done. A prepaid (website) order
    // refunds through the same path as a rejection. Dine-in orders simply
    // drop off the session bill (the bill only counts live statuses).
    const orderId = Number(body.orderId);
    const order = await ownOrder(orderId);
    if (!order) return fail(404, "Order not found");
    if (order.status !== "in_kitchen") return fail(400, "Only an order still in the kitchen can be voided");
    if (order.sessionId) {
      const sess = (await db.select().from(T.tableSessions).where(eq(T.tableSessions.id, order.sessionId)).limit(1))[0];
      if (sess?.status === "paid") return fail(400, "That table has already paid — see a manager about a refund instead");
    }
    await db.update(T.orders).set({ status: "cancelled" }).where(eq(T.orders.id, orderId));
    await audit(r.id, actor, "order.void", "order", orderId, String(body.reason ?? ""));
    const pays = await db.select().from(T.payments)
      .where(and(eq(T.payments.orderId, orderId), eq(T.payments.status, "succeeded")));
    for (const p of pays) {
      await db.update(T.payments).set({ status: "refunded" }).where(eq(T.payments.id, p.id));
      await audit(r.id, actor, "payment.refund_void", "payment", p.id, `order ${orderId} voided`);
    }
    return ok({ ok: true });
  }

  if (action === "bumpItem") {
    const itemId = Number(body.itemId);
    const item = (await db.select().from(T.orderItems).where(eq(T.orderItems.id, itemId)).limit(1))[0];
    if (!item) return fail(404, "Item not found");
    if (item.status === "done") return ok({ ok: true });
    if (item.firedAt === null) return fail(400, "That course has not been fired");
    // Status guard: only items of an approved (in-kitchen) order can be
    // bumped — a pending or rejected order must never reach the pass.
    const parent = await ownOrder(item.orderId);
    if (!parent || parent.status !== "in_kitchen") {
      return fail(400, "That order is not in the kitchen");
    }
    await db.update(T.orderItems).set({ status: "done" }).where(eq(T.orderItems.id, itemId));
    // Inventory is decremented only after the item transitions from queued to
    // done. The status guard above makes retries idempotent; stockQty -1 means
    // the owner intentionally chose not to track this menu item.
    if (item.menuItemId !== null) {
      const menuItem = (await db.select().from(T.menuItems)
        .where(and(eq(T.menuItems.id, item.menuItemId), eq(T.menuItems.restaurantId, r.id))).limit(1))[0];
      if (menuItem && menuItem.stockQty >= 0) {
        await db.update(T.menuItems).set({ stockQty: sql`MAX(0, ${T.menuItems.stockQty} - ${item.qty})` })
          .where(and(eq(T.menuItems.id, menuItem.id), eq(T.menuItems.restaurantId, r.id)));
        await audit(r.id, actor, "inventory.stock_deduct", "menu_item", menuItem.id, `${item.qty} served from order ${item.orderId}`);
      }
    }
    const remaining = await db.select().from(T.orderItems).where(and(eq(T.orderItems.orderId, item.orderId), eq(T.orderItems.status, "queued"), isNotNull(T.orderItems.firedAt)));
    const allDone = !(await db.select().from(T.orderItems).where(and(eq(T.orderItems.orderId, item.orderId), inArray(T.orderItems.status, ["queued", "served"]))).limit(1)).length;
    if (!remaining.length && allDone) {
      await db.update(T.orders).set({ status: "served" }).where(eq(T.orders.id, item.orderId));
      const order = (await db.select().from(T.orders).where(eq(T.orders.id, item.orderId)).limit(1))[0];
      if (order?.kind === "web-delivery") {
        const dj = J<Record<string, unknown>>(order.deliveryJson, {});
        dj.courierStatus = "courier assigned (simulated)";
        dj.trackingToken = `trk-${order.id}-${Math.random().toString(36).slice(2, 8)}`;
        await db.update(T.orders).set({ deliveryJson: JSON.stringify(dj) }).where(eq(T.orders.id, order.id));
      }
    }
    return ok({ ok: true });
  }

  if (action === "serveOrder") {
    const orderId = Number(body.orderId);
    const order = await ownOrder(orderId);
    if (!order) return fail(404, "Order not found");
    if (order.status === "served") return ok({ ok: true });
    // Status guard: only an approved, in-kitchen order can be served. This
    // is what stops the staff-approval gate being routed around — a pending
    // or rejected order can never become billable via serve.
    if (order.status !== "in_kitchen") {
      return fail(400, "Only an approved order in the kitchen can be served");
    }
    const unfired = await db.select({ id: T.orderItems.id }).from(T.orderItems)
      .where(and(eq(T.orderItems.orderId, orderId), isNull(T.orderItems.firedAt), inArray(T.orderItems.status, ["queued", "done"]))).limit(1);
    if (unfired.length) return fail(400, "Fire all courses before serving this order");
    await db.update(T.orderItems).set({ status: "served" }).where(and(eq(T.orderItems.orderId, orderId), isNotNull(T.orderItems.firedAt)));
    await db.update(T.orders).set({ status: "served" }).where(eq(T.orders.id, orderId));
    return ok({ ok: true });
  }

  if (action === "callAck" || action === "callClear") {
    const callId = Number(body.callId);
    const call = (await db.select().from(T.waiterCalls).where(eq(T.waiterCalls.id, callId)).limit(1))[0];
    if (!call || call.restaurantId !== r.id) return fail(404, "Call not found");
    await db.update(T.waiterCalls).set({ status: action === "callAck" ? "acknowledged" : "cleared", ackBy: staff.id }).where(eq(T.waiterCalls.id, callId));
    return ok({ ok: true });
  }

  if (action === "manualOrder") {
    // POS / staff-built order: staff are the approver, so it goes straight to the kitchen.
    try {
      let sessionId: number | null = null; let label = "Counter";
      if (body.tableId) {
        if (!(await ownTable(Number(body.tableId)))) return fail(404, "Table not found");
        const members = await groupMembers(Number(body.tableId));
        let primaryId = Number(body.tableId);
        if (members[0]?.groupId) { const grp = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, members[0].groupId)).limit(1))[0]; if (grp) primaryId = grp.primaryTableId; }
        const sess = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, primaryId), inArray(T.tableSessions.status, ["open", "paid"]))).orderBy(desc(T.tableSessions.id)).limit(1))[0];
        if (!sess) return fail(400, "Open the table's session first");
        sessionId = sess.id; label = await simpleLabel(primaryId);
      }
      const order = await insertOrder({
        restaurant: r, sessionId, kind: body.tableId ? "dinein" : "pos",
        guestName: String(body.guestName ?? "Counter"), idempotencyKey: String(body.idempotencyKey ?? `pos-${token(9)}`),
        lines: (body.items ?? []) as never, tableLabel: label, placedByStaffId: staff.id, autoApproveBy: staff.id,
        enforceRequired: false,
      });
      return ok({ order: { id: order.id, status: order.status, totalCents: order.subtotalCents + order.taxCents } });
    } catch (e) {
      return fail(400, safeMessage(e, "Order failed"));
    }
  }

  if (action === "posPay" || action === "posSplitPay") {
    // Record payment for a POS (counter) order with no session.
    const orderId = Number(body.orderId);
    const order = await ownOrder(orderId);
    if (!order) return fail(404, "Order not found");
    const idem = String(body.idempotencyKey ?? `pospay-${orderId}`);
    const existing = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, idem)).limit(1);
    if (existing.length) return ok({ payment: existing[0] });
    const prior = await db.select().from(T.payments).where(and(eq(T.payments.orderId, orderId), eq(T.payments.restaurantId, r.id), inArray(T.payments.status, ["succeeded", "pending_cash"])));
    const paidCents = prior.reduce((sum, p) => sum + p.amountCents, 0);
    const totalCents = order.subtotalCents + order.taxCents + order.deliveryFeeCents;
    const amountCents = body.amountCents === undefined ? totalCents - paidCents : Number(body.amountCents);
    const tipCents = Math.max(0, Number(body.tipCents ?? 0));
    if (!Number.isInteger(amountCents) || amountCents <= 0 || amountCents > totalCents - paidCents) return fail(400, "Payment amount exceeds the remaining balance");
    if (!Number.isInteger(tipCents) || tipCents > amountCents) return fail(400, "Tip amount is invalid");
    const method = body.method === "cash" ? "cash" : body.method === "card" ? "sim-card" : "sim-card";
    const [p] = await db.insert(T.payments).values({
      restaurantId: r.id, sessionId: null, orderId, provider: method,
      amountCents, tipCents, status: "succeeded",
      idempotencyKey: idem, createdAt: now(),
    }).returning();
    if (paidCents + amountCents >= totalCents) await db.update(T.orders).set({ status: "completed" }).where(and(eq(T.orders.id, orderId), inArray(T.orders.status, ["in_kitchen", "served", "completed"])));
    await audit(r.id, actor, "payment.pos", "payment", p.id, `order ${orderId}`);
    return ok({ payment: p, remainingCents: Math.max(0, totalCents - paidCents - amountCents) });
  }

  if (action === "posRefund") {
    const paymentId = Number(body.paymentId); const payment = (await db.select().from(T.payments).where(and(eq(T.payments.id, paymentId), eq(T.payments.restaurantId, r.id))).limit(1))[0];
    if (!payment || payment.status !== "succeeded") return fail(404, "Payment not found or already refunded");
    await db.update(T.payments).set({ status: "refunded" }).where(eq(T.payments.id, payment.id));
    await audit(r.id, actor, "payment.pos_refund", "payment", payment.id, String(body.reason ?? "manager refund"));
    return ok({ ok: true, paymentId: payment.id, status: "refunded" });
  }

  if (action === "confirmCash") {
    const paymentId = Number(body.paymentId);
    const p = (await db.select().from(T.payments).where(eq(T.payments.id, paymentId)).limit(1))[0];
    if (!p || p.restaurantId !== r.id || p.status !== "pending_cash") return fail(400, "Payment not awaiting cash confirmation");
    await db.update(T.payments).set({ status: "succeeded" }).where(eq(T.payments.id, paymentId));
    if (p.shareId) await db.update(T.paymentShares).set({ status: "paid", paymentId }).where(eq(T.paymentShares.id, p.shareId));
    if (p.sessionId) {
      const bill = await sessionBill(p.sessionId);
      if (bill.dueCents <= 0 && !bill.shares.some((s) => s.status === "open")) {
        await db.update(T.tableSessions).set({ status: "paid" }).where(eq(T.tableSessions.id, p.sessionId));
      }
    }
    await audit(r.id, actor, "payment.cash_confirm", "payment", paymentId, "");
    return ok({ ok: true });
  }

  if (action === "combine") {
    const ids: number[] = (body.tableIds as number[] ?? []).map(Number).filter(Boolean);
    if (ids.length < 2) return fail(400, "Pick at least two tables");
    for (const id of ids) if (!(await ownTable(id))) return fail(404, "Table not found");
    const primaryId = ids[0];
    const [grp] = await db.insert(T.tableGroups).values({ restaurantId: r.id, primaryTableId: primaryId }).returning();
    // Merge any live secondary sessions into the primary session.
    let primarySession = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, primaryId), inArray(T.tableSessions.status, ["open", "paid"]))).orderBy(desc(T.tableSessions.id)).limit(1))[0] ?? null;
    for (const id of ids) {
      await db.update(T.diningTables).set({ groupId: grp.id }).where(eq(T.diningTables.id, id));
    }
    for (const id of ids.slice(1)) {
      const sec = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, id), inArray(T.tableSessions.status, ["open", "paid"]))).orderBy(desc(T.tableSessions.id)).limit(1))[0];
      if (sec) {
        if (!primarySession) {
          await db.update(T.tableSessions).set({ tableId: primaryId }).where(eq(T.tableSessions.id, sec.id));
          primarySession = { ...sec, tableId: primaryId };
        } else {
          await db.update(T.orders).set({ sessionId: primarySession.id }).where(eq(T.orders.sessionId, sec.id));
          await db.update(T.waiterCalls).set({ sessionId: primarySession.id }).where(eq(T.waiterCalls.sessionId, sec.id));
          await db.update(T.payments).set({ sessionId: primarySession.id }).where(eq(T.payments.sessionId, sec.id));
          await db.update(T.tableSessions).set({ status: "closed", closedAt: now() }).where(eq(T.tableSessions.id, sec.id));
        }
      }
    }
    if (primarySession) {
      const label = await simpleLabel(primaryId);
      await db.update(T.tableSessions).set({ snapshotLabel: label }).where(eq(T.tableSessions.id, primarySession.id));
      const sessOrders = await db.select().from(T.orders).where(eq(T.orders.sessionId, primarySession.id));
      for (const o of sessOrders) await db.update(T.orders).set({ tableLabel: label }).where(eq(T.orders.id, o.id));
    }
    await audit(r.id, actor, "table.combine", "table_group", grp.id, ids.join("+"));
    return ok({ ok: true, groupId: grp.id });
  }

  if (action === "separate") {
    const tableId = Number(body.tableId);
    const t = await ownTable(tableId);
    if (!t?.groupId) return fail(400, "Table is not combined");
    const gid = t.groupId;
    await db.update(T.diningTables).set({ groupId: null }).where(eq(T.diningTables.id, tableId));
    const remaining = await db.select().from(T.diningTables).where(eq(T.diningTables.groupId, gid));
    if (remaining.length <= 1) {
      for (const m of remaining) await db.update(T.diningTables).set({ groupId: null }).where(eq(T.diningTables.id, m.id));
      await db.delete(T.tableGroups).where(eq(T.tableGroups.id, gid));
    }
    await audit(r.id, actor, "table.separate", "dining_table", tableId, "orders stay with the primary table");
    return ok({ ok: true });
  }

  if (action === "moveSession") {
    const sessionId = Number(body.sessionId);
    const toTableId = Number(body.toTableId);
    const session = await ownSession(sessionId);
    if (!session) return fail(404, "Session not found");
    if (!(await ownTable(toTableId))) return fail(404, "Table not found");
    const target = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, toTableId), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1))[0];
    if (target) return { status: 409, body: { error: "Target table is occupied — merge or swap instead", canMergeSwap: true } };
    const fromLabel = await simpleLabel(session.tableId);
    const toLabel = await simpleLabel(toTableId);
    await db.update(T.tableSessions).set({ tableId: toTableId, movedFromLabel: fromLabel, snapshotLabel: toLabel, prevTableIds: JSON.stringify([...J<number[]>(session.prevTableIds, []), session.tableId]) }).where(eq(T.tableSessions.id, sessionId));
    await db.update(T.diningTables).set({ needsClearing: 1 }).where(eq(T.diningTables.id, session.tableId));
    const sessOrders = await db.select().from(T.orders).where(eq(T.orders.sessionId, sessionId));
    for (const o of sessOrders) {
      await db.update(T.orders).set({ tableLabel: toLabel }).where(eq(T.orders.id, o.id));
      await db.update(T.orderItems).set({ movedFlag: `Moved ${fromLabel} → ${toLabel}` }).where(and(eq(T.orderItems.orderId, o.id), eq(T.orderItems.status, "queued")));
    }
    await audit(r.id, actor, "session.move", "table_session", sessionId, `${fromLabel} -> ${toLabel}`);
    return ok({ ok: true });
  }

  if (action === "swapSessions") {
    const aId = Number(body.sessionId), bTable = Number(body.toTableId);
    const a = await ownSession(aId);
    if (!(await ownTable(bTable))) return fail(404, "Table not found");
    const b = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, bTable), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1))[0];
    if (!a || !b) return fail(400, "Both sessions must be open to swap");
    const aLabel = await simpleLabel(a.tableId), bLabel = await simpleLabel(b.tableId);
    await db.update(T.tableSessions).set({ tableId: b.tableId, snapshotLabel: bLabel, movedFromLabel: aLabel, prevTableIds: JSON.stringify([...J<number[]>(a.prevTableIds, []), a.tableId]) }).where(eq(T.tableSessions.id, a.id));
    await db.update(T.tableSessions).set({ tableId: a.tableId, snapshotLabel: aLabel, movedFromLabel: bLabel, prevTableIds: JSON.stringify([...J<number[]>(b.prevTableIds, []), b.tableId]) }).where(eq(T.tableSessions.id, b.id));
    for (const [sess, label] of [[a, bLabel], [b, aLabel]] as const) {
      const os = await db.select().from(T.orders).where(eq(T.orders.sessionId, sess.id));
      for (const o of os) await db.update(T.orders).set({ tableLabel: label }).where(eq(T.orders.id, o.id));
    }
    await audit(r.id, actor, "session.swap", "table_session", a.id, `${aLabel} <-> ${bLabel}`);
    return ok({ ok: true });
  }

  if (action === "blockDevice") {
    if (!body.sessionId || !body.deviceId) return fail(400, "sessionId and deviceId required");
    if (!(await ownSession(Number(body.sessionId)))) return fail(404, "Session not found");
    await db.insert(T.blockedDevices).values({ sessionId: Number(body.sessionId), deviceId: String(body.deviceId) });
    await audit(r.id, actor, "device.block", "table_session", Number(body.sessionId), "");
    return ok({ ok: true });
  }

  if (action === "writeOffShare") {
    if (!needManager()) return fail(403, "Manager or owner only");
    const mgrPin = String(body.managerPin ?? "");
    // The authorising manager must belong to THIS restaurant — a manager
    // PIN from another tenant must never write off this tenant's money.
    const mgrRows = await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.active, 1), eq(T.staffUsers.restaurantId, r.id), inArray(T.staffUsers.role, ["manager", "owner"])));
    const mgr = mgrRows.find((x) => pinMatches(x.pinHash, mgrPin));
    if (!mgr) return fail(403, "Manager PIN not recognised");
    const shareId = Number(body.shareId);
    const share = (await db.select().from(T.paymentShares).where(eq(T.paymentShares.id, shareId)).limit(1))[0];
    if (!share || !(await ownSession(share.sessionId))) return fail(404, "Share not found");
    await db.update(T.paymentShares).set({ status: "written_off" }).where(eq(T.paymentShares.id, shareId));
    await audit(r.id, actor, "share.writeoff", "payment_share", shareId, `authorised by ${mgr.name}`);
    return ok({ ok: true });
  }

  if (action === "redeemReward") {
    // Failed redemption attempts are throttled per staff member — reward
    // codes are short enough that unlimited guessing would find one.
    const redeemKey = `redeem:${staff.id}:${clientKey(req)}`;
    if (isLocked(redeemKey)) return fail(429, "Too many code attempts — wait a few minutes");
    const failRedeem = (msg: string, status: number) => {
      recordFailure(redeemKey, 10, 15 * 60 * 1000, 5 * 60 * 1000);
      return fail(status, msg);
    };
    const hash = sha(`reward:${String(body.code ?? "").trim().toUpperCase()}`);
    const rows = await db.select().from(T.rewards).where(eq(T.rewards.codeHash, hash)).limit(1);
    if (!rows.length) return failRedeem("Code not recognised", 404);
    const rw = rows[0];
    // Rewards are per-restaurant: a code issued by another tenant's guest
    // programme is not redeemable here.
    const rwGuest = (await db.select().from(T.retentionGuests).where(eq(T.retentionGuests.id, rw.guestId)).limit(1))[0];
    if (!rwGuest || rwGuest.restaurantId !== r.id) return failRedeem("Code not recognised", 404);
    if (rw.status !== "issued") return failRedeem(`That code is already ${rw.status}`, 400);
    if (rw.expiresAt < now()) { await db.update(T.rewards).set({ status: "expired" }).where(eq(T.rewards.id, rw.id)); return failRedeem("That code has expired", 400); }
    clearFailures(redeemKey);
    await db.update(T.rewards).set({ status: "redeemed", redeemedSessionId: body.sessionId ? Number(body.sessionId) : null }).where(eq(T.rewards.id, rw.id));
    await audit(r.id, actor, "reward.redeem", "reward", rw.id, rw.offerText);
    return ok({ ok: true, offerText: rw.offerText });
  }

  return fail(400, "Unknown action");
}
