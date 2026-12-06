import { NextRequest, NextResponse } from "next/server";
import { eq, and, inArray, desc, gte } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, now, pinMatches, token } from "@/lib/core";
import { clientKey, isLocked, recordFailure, clearFailures } from "@/lib/ratelimit";
import { currentStaff } from "@/lib/auth";
import { getRestaurant, menuFull, insertOrder, sessionBill, simpleLabel, groupMembers, audit } from "@/lib/service";

async function guard() {
  await ensureSeeded();
  const staff = await currentStaff();
  if (!staff) return { err: NextResponse.json({ error: "Sign in with a staff PIN" }, { status: 401 }) };
  return { staff };
}

export async function GET(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err;
  const staff = g.staff!;
  const r = await getRestaurant();
  const db = getDb();
  const stationFilter = req.nextUrl.searchParams.get("station");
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
    floor.push({
      primaryTableId: sessTableId,
      label: await simpleLabel(sessTableId),
      members: members.map((m) => ({ id: m.id, label: m.label, seats: m.seats, section: m.section, needsClearing: m.needsClearing })),
      section: t.section, status, sessionId: session?.id ?? null,
      sessionStatus: session?.status ?? null, pendingCount, openCallCount, dueCents,
      needsClearing: members.some((m) => m.needsClearing === 1),
      openedAt: session?.openedAt ?? null,
      shares: sessionShares,
    });
  }
  const pendingOrdersRaw = await db.select().from(T.orders).where(eq(T.orders.status, "pending")).orderBy(T.orders.id);
  const pendingOrders = [];
  for (const o of pendingOrdersRaw) {
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    pendingOrders.push({ ...o, flags: J<string[]>(o.flagsJson, []), items: items.map((i) => ({ ...i, modifiers: J(i.modifiersJson, []) })) });
  }
  const callsRaw = await db.select().from(T.waiterCalls).where(inArray(T.waiterCalls.status, ["open", "acknowledged"])).orderBy(T.waiterCalls.id);
  // KDS: approved orders' items, grouped by station
  const activeOrders = await db.select().from(T.orders).where(inArray(T.orders.status, ["in_kitchen", "served"])).orderBy(T.orders.id);
  const kds = [];
  for (const o of activeOrders) {
    let items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    if (stationFilter) items = items.filter((i) => String(i.stationId) === stationFilter);
    if (!items.length) continue;
    kds.push({ orderId: o.id, kind: o.kind, tableLabel: o.tableLabel, guestName: o.guestName, status: o.status, createdAt: o.createdAt, approvedAt: o.approvedAt, items: items.map((i) => ({ ...i, modifiers: J(i.modifiersJson, []) })) });
  }
  const stations = await db.select().from(T.stations).where(eq(T.stations.restaurantId, r.id)).orderBy(T.stations.sortOrder);
  const pendingCash = await db.select().from(T.payments).where(eq(T.payments.status, "pending_cash"));
  return NextResponse.json({
    staff: { id: staff.id, name: staff.name, role: staff.role },
    restaurant: { name: r.name, primaryColor: r.primaryColor, accentColor: r.accentColor },
    floor, pendingOrders, calls: callsRaw, kds, stations, pendingCash,
    menu: await menuFull(r.id),
  });
}

export async function POST(req: NextRequest) {
  try {
    return await postInner(req);
  } catch (e) {
    console.error("staff POST failed", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

// Role matrix (scope §6): kitchen screens may only bump items; closing a
// session, confirming cash, and moving money/tables around needs a manager
// or the owner; write-offs additionally re-check a manager PIN (below).
const MANAGER_ACTIONS = new Set(["closeSession", "confirmCash", "combine", "separate", "moveSession", "swapSessions", "blockDevice"]);
const KITCHEN_ACTIONS = new Set(["bumpItem"]);

async function postInner(req: NextRequest) {
  const g = await guard(); if (g.err) return g.err;
  const staff = g.staff!;
  const r = await getRestaurant();
  const db = getDb();
  const body = await req.json().catch(() => ({}));
  const action = String(body.action ?? "");
  const actor = `${staff.name} (${staff.role})`;
  const needManager = () => ["manager", "owner"].includes(staff.role);
  if (staff.role === "kitchen" && !KITCHEN_ACTIONS.has(action)) {
    return NextResponse.json({ error: "Kitchen screens can only mark items done" }, { status: 403 });
  }
  if (MANAGER_ACTIONS.has(action) && !needManager()) {
    return NextResponse.json({ error: "Manager or owner only" }, { status: 403 });
  }

  if (action === "openSession") {
    const tableId = Number(body.tableId);
    const members = await groupMembers(tableId);
    const primaryId = members.length ? (await (async () => {
      const t0 = members[0];
      if (t0.groupId) { const grp = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, t0.groupId)).limit(1))[0]; return grp?.primaryTableId ?? tableId; }
      return tableId;
    })()) : tableId;
    const existing = await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, primaryId), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1);
    if (existing.length) return NextResponse.json({ error: "That table already has an open session" }, { status: 400 });
    const label = await simpleLabel(primaryId);
    const [sess] = await db.insert(T.tableSessions).values({
      restaurantId: r.id, tableId: primaryId, status: "open", openedBy: staff.id, openedAt: now(),
      expiresAt: now() + 3 * 3600 * 1000, guestCount: Number(body.guestCount ?? 0), snapshotLabel: label,
    }).returning();
    for (const m of members) await db.update(T.diningTables).set({ needsClearing: 0 }).where(eq(T.diningTables.id, m.id));
    await audit(r.id, actor, "session.open", "table_session", sess.id, label);
    return NextResponse.json({ session: sess });
  }

  if (action === "closeSession") {
    const sessionId = Number(body.sessionId);
    const session = (await db.select().from(T.tableSessions).where(eq(T.tableSessions.id, sessionId)).limit(1))[0];
    if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    const bill = await sessionBill(sessionId);
    const openShares = bill.shares.filter((s) => s.status === "open");
    if (bill.dueCents > 0 || openShares.length) {
      return NextResponse.json({ error: `Session has an open balance of $${((bill.dueCents) / 100).toFixed(2)}${openShares.length ? " and unpaid shares" : ""} — resolve it before closing` }, { status: 400 });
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
    return NextResponse.json({ ok: true });
  }

  if (action === "clearTable") {
    await db.update(T.diningTables).set({ needsClearing: 0 }).where(eq(T.diningTables.id, Number(body.tableId)));
    return NextResponse.json({ ok: true });
  }

  if (action === "approveOrder" || action === "rejectOrder") {
    const orderId = Number(body.orderId);
    const order = (await db.select().from(T.orders).where(eq(T.orders.id, orderId)).limit(1))[0];
    if (!order || order.status !== "pending") return NextResponse.json({ error: "Order is not pending" }, { status: 400 });
    if (action === "approveOrder") {
      await db.update(T.orders).set({ status: "in_kitchen", approvedBy: staff.id, approvedAt: now() }).where(eq(T.orders.id, orderId));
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
    return NextResponse.json({ ok: true });
  }

  if (action === "bumpItem") {
    const itemId = Number(body.itemId);
    const item = (await db.select().from(T.orderItems).where(eq(T.orderItems.id, itemId)).limit(1))[0];
    if (!item) return NextResponse.json({ error: "Item not found" }, { status: 404 });
    if (item.status === "done") return NextResponse.json({ ok: true });
    // Status guard: only items of an approved (in-kitchen) order can be
    // bumped — a pending or rejected order must never reach the pass.
    const parent = (await db.select().from(T.orders).where(eq(T.orders.id, item.orderId)).limit(1))[0];
    if (!parent || parent.status !== "in_kitchen") {
      return NextResponse.json({ error: "That order is not in the kitchen" }, { status: 400 });
    }
    await db.update(T.orderItems).set({ status: "done" }).where(eq(T.orderItems.id, itemId));
    const remaining = await db.select().from(T.orderItems).where(and(eq(T.orderItems.orderId, item.orderId), eq(T.orderItems.status, "queued")));
    if (!remaining.length) {
      await db.update(T.orders).set({ status: "served" }).where(eq(T.orders.id, item.orderId));
      const order = (await db.select().from(T.orders).where(eq(T.orders.id, item.orderId)).limit(1))[0];
      if (order?.kind === "web-delivery") {
        const dj = J<Record<string, unknown>>(order.deliveryJson, {});
        dj.courierStatus = "courier assigned (simulated)";
        dj.trackingToken = `trk-${order.id}-${Math.random().toString(36).slice(2, 8)}`;
        await db.update(T.orders).set({ deliveryJson: JSON.stringify(dj) }).where(eq(T.orders.id, order.id));
      }
    }
    return NextResponse.json({ ok: true });
  }

  if (action === "serveOrder") {
    const orderId = Number(body.orderId);
    const order = (await db.select().from(T.orders).where(eq(T.orders.id, orderId)).limit(1))[0];
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.status === "served") return NextResponse.json({ ok: true });
    // Status guard: only an approved, in-kitchen order can be served. This
    // is what stops the staff-approval gate being routed around — a pending
    // or rejected order can never become billable via serve.
    if (order.status !== "in_kitchen") {
      return NextResponse.json({ error: "Only an approved order in the kitchen can be served" }, { status: 400 });
    }
    await db.update(T.orderItems).set({ status: "served" }).where(eq(T.orderItems.orderId, orderId));
    await db.update(T.orders).set({ status: "served" }).where(eq(T.orders.id, orderId));
    return NextResponse.json({ ok: true });
  }

  if (action === "callAck" || action === "callClear") {
    const callId = Number(body.callId);
    await db.update(T.waiterCalls).set({ status: action === "callAck" ? "acknowledged" : "cleared", ackBy: staff.id }).where(eq(T.waiterCalls.id, callId));
    return NextResponse.json({ ok: true });
  }

  if (action === "manualOrder") {
    // POS / staff-built order: staff are the approver, so it goes straight to the kitchen.
    try {
      let sessionId: number | null = null; let label = "Counter";
      if (body.tableId) {
        const members = await groupMembers(Number(body.tableId));
        let primaryId = Number(body.tableId);
        if (members[0]?.groupId) { const grp = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, members[0].groupId)).limit(1))[0]; if (grp) primaryId = grp.primaryTableId; }
        const sess = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, primaryId), inArray(T.tableSessions.status, ["open", "paid"]))).orderBy(desc(T.tableSessions.id)).limit(1))[0];
        if (!sess) return NextResponse.json({ error: "Open the table's session first" }, { status: 400 });
        sessionId = sess.id; label = await simpleLabel(primaryId);
      }
      const order = await insertOrder({
        restaurant: r, sessionId, kind: body.tableId ? "dinein" : "pos",
        guestName: String(body.guestName ?? "Counter"), idempotencyKey: String(body.idempotencyKey ?? `pos-${token(9)}`),
        lines: body.items ?? [], tableLabel: label, placedByStaffId: staff.id, autoApproveBy: staff.id,
        enforceRequired: false,
      });
      return NextResponse.json({ order: { id: order.id, status: order.status, totalCents: order.subtotalCents + order.taxCents } });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      return NextResponse.json({ error: m && !/sqlite|unique constraint|sql/i.test(m) ? m : "Order failed" }, { status: 400 });
    }
  }

  if (action === "posPay") {
    // Record payment for a POS (counter) order with no session.
    const orderId = Number(body.orderId);
    const order = (await db.select().from(T.orders).where(eq(T.orders.id, orderId)).limit(1))[0];
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const idem = String(body.idempotencyKey ?? `pospay-${orderId}`);
    const existing = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, idem)).limit(1);
    if (existing.length) return NextResponse.json({ payment: existing[0] });
    const [p] = await db.insert(T.payments).values({
      restaurantId: r.id, sessionId: null, orderId, provider: body.method === "cash" ? "cash" : "sim-card",
      amountCents: order.subtotalCents + order.taxCents, tipCents: 0, status: "succeeded",
      idempotencyKey: idem, createdAt: now(),
    }).returning();
    await db.update(T.orders).set({ status: "completed" }).where(and(eq(T.orders.id, orderId), eq(T.orders.status, "served")));
    await audit(r.id, actor, "payment.pos", "payment", p.id, `order ${orderId}`);
    return NextResponse.json({ payment: p });
  }

  if (action === "confirmCash") {
    const paymentId = Number(body.paymentId);
    const p = (await db.select().from(T.payments).where(eq(T.payments.id, paymentId)).limit(1))[0];
    if (!p || p.status !== "pending_cash") return NextResponse.json({ error: "Payment not awaiting cash confirmation" }, { status: 400 });
    await db.update(T.payments).set({ status: "succeeded" }).where(eq(T.payments.id, paymentId));
    if (p.shareId) await db.update(T.paymentShares).set({ status: "paid", paymentId }).where(eq(T.paymentShares.id, p.shareId));
    if (p.sessionId) {
      const bill = await sessionBill(p.sessionId);
      if (bill.dueCents <= 0 && !bill.shares.some((s) => s.status === "open")) {
        await db.update(T.tableSessions).set({ status: "paid" }).where(eq(T.tableSessions.id, p.sessionId));
      }
    }
    await audit(r.id, actor, "payment.cash_confirm", "payment", paymentId, "");
    return NextResponse.json({ ok: true });
  }

  if (action === "combine") {
    const ids: number[] = (body.tableIds ?? []).map(Number).filter(Boolean);
    if (ids.length < 2) return NextResponse.json({ error: "Pick at least two tables" }, { status: 400 });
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
    return NextResponse.json({ ok: true, groupId: grp.id });
  }

  if (action === "separate") {
    const tableId = Number(body.tableId);
    const t = (await db.select().from(T.diningTables).where(eq(T.diningTables.id, tableId)).limit(1))[0];
    if (!t?.groupId) return NextResponse.json({ error: "Table is not combined" }, { status: 400 });
    const gid = t.groupId;
    await db.update(T.diningTables).set({ groupId: null }).where(eq(T.diningTables.id, tableId));
    const remaining = await db.select().from(T.diningTables).where(eq(T.diningTables.groupId, gid));
    if (remaining.length <= 1) {
      for (const m of remaining) await db.update(T.diningTables).set({ groupId: null }).where(eq(T.diningTables.id, m.id));
      await db.delete(T.tableGroups).where(eq(T.tableGroups.id, gid));
    }
    await audit(r.id, actor, "table.separate", "dining_table", tableId, "orders stay with the primary table");
    return NextResponse.json({ ok: true });
  }

  if (action === "moveSession") {
    const sessionId = Number(body.sessionId);
    const toTableId = Number(body.toTableId);
    const session = (await db.select().from(T.tableSessions).where(eq(T.tableSessions.id, sessionId)).limit(1))[0];
    if (!session) return NextResponse.json({ error: "Session not found" }, { status: 404 });
    const target = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, toTableId), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1))[0];
    if (target) return NextResponse.json({ error: "Target table is occupied — merge or swap instead", canMergeSwap: true }, { status: 409 });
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
    return NextResponse.json({ ok: true });
  }

  if (action === "swapSessions") {
    const aId = Number(body.sessionId), bTable = Number(body.toTableId);
    const a = (await db.select().from(T.tableSessions).where(eq(T.tableSessions.id, aId)).limit(1))[0];
    const b = (await db.select().from(T.tableSessions).where(and(eq(T.tableSessions.tableId, bTable), inArray(T.tableSessions.status, ["open", "paid"]))).limit(1))[0];
    if (!a || !b) return NextResponse.json({ error: "Both sessions must be open to swap" }, { status: 400 });
    const aLabel = await simpleLabel(a.tableId), bLabel = await simpleLabel(b.tableId);
    await db.update(T.tableSessions).set({ tableId: b.tableId, snapshotLabel: bLabel, movedFromLabel: aLabel, prevTableIds: JSON.stringify([...J<number[]>(a.prevTableIds, []), a.tableId]) }).where(eq(T.tableSessions.id, a.id));
    await db.update(T.tableSessions).set({ tableId: a.tableId, snapshotLabel: aLabel, movedFromLabel: bLabel, prevTableIds: JSON.stringify([...J<number[]>(b.prevTableIds, []), b.tableId]) }).where(eq(T.tableSessions.id, b.id));
    for (const [sess, label] of [[a, bLabel], [b, aLabel]] as const) {
      const os = await db.select().from(T.orders).where(eq(T.orders.sessionId, sess.id));
      for (const o of os) await db.update(T.orders).set({ tableLabel: label }).where(eq(T.orders.id, o.id));
    }
    await audit(r.id, actor, "session.swap", "table_session", a.id, `${aLabel} <-> ${bLabel}`);
    return NextResponse.json({ ok: true });
  }

  if (action === "blockDevice") {
    if (!body.sessionId || !body.deviceId) return NextResponse.json({ error: "sessionId and deviceId required" }, { status: 400 });
    await db.insert(T.blockedDevices).values({ sessionId: Number(body.sessionId), deviceId: String(body.deviceId) });
    await audit(r.id, actor, "device.block", "table_session", Number(body.sessionId), "");
    return NextResponse.json({ ok: true });
  }

  if (action === "writeOffShare") {
    if (!needManager()) return NextResponse.json({ error: "Manager or owner only" }, { status: 403 });
    const mgrPin = String(body.managerPin ?? "");
    const mgrRows = await db.select().from(T.staffUsers)
      .where(and(eq(T.staffUsers.active, 1), inArray(T.staffUsers.role, ["manager", "owner"])));
    const mgr = mgrRows.find((x) => pinMatches(x.pinHash, mgrPin));
    if (!mgr) return NextResponse.json({ error: "Manager PIN not recognised" }, { status: 403 });
    const shareId = Number(body.shareId);
    await db.update(T.paymentShares).set({ status: "written_off" }).where(eq(T.paymentShares.id, shareId));
    await audit(r.id, actor, "share.writeoff", "payment_share", shareId, `authorised by ${mgr.name}`);
    return NextResponse.json({ ok: true });
  }

  if (action === "redeemReward") {
    // Failed redemption attempts are throttled per staff member — reward
    // codes are short enough that unlimited guessing would find one.
    const redeemKey = `redeem:${staff.id}:${clientKey(req)}`;
    if (isLocked(redeemKey)) return NextResponse.json({ error: "Too many code attempts — wait a few minutes" }, { status: 429 });
    const fail = (msg: string, status: number) => {
      recordFailure(redeemKey, 10, 15 * 60 * 1000, 5 * 60 * 1000);
      return NextResponse.json({ error: msg }, { status });
    };
    const { sha } = await import("@/lib/core");
    const hash = sha(`reward:${String(body.code ?? "").trim().toUpperCase()}`);
    const rows = await db.select().from(T.rewards).where(eq(T.rewards.codeHash, hash)).limit(1);
    if (!rows.length) return fail("Code not recognised", 404);
    const rw = rows[0];
    if (rw.status !== "issued") return fail(`That code is already ${rw.status}`, 400);
    if (rw.expiresAt < now()) { await db.update(T.rewards).set({ status: "expired" }).where(eq(T.rewards.id, rw.id)); return fail("That code has expired", 400); }
    clearFailures(redeemKey);
    await db.update(T.rewards).set({ status: "redeemed", redeemedSessionId: body.sessionId ? Number(body.sessionId) : null }).where(eq(T.rewards.id, rw.id));
    await audit(r.id, actor, "reward.redeem", "reward", rw.id, rw.offerText);
    return NextResponse.json({ ok: true, offerText: rw.offerText });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
