import { NextRequest, NextResponse } from "next/server";
import { eq, and, inArray, gte, desc } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, now, sha, haversineM } from "@/lib/core";
import { getRestaurant, menuFull, insertOrder, sessionBill, simpleLabel } from "@/lib/service";
import { createPayment } from "@/lib/payments";

async function resolveTable(token: string) {
  const db = getDb();
  const table = (await db.select().from(T.diningTables).where(eq(T.diningTables.qrToken, token)).limit(1))[0];
  if (!table) return null;
  // If this table is a non-primary member of a group, its session lives on the primary.
  let sessionTableId = table.id;
  if (table.groupId) {
    const g = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, table.groupId)).limit(1))[0];
    if (g) sessionTableId = g.primaryTableId;
  }
  let session: typeof T.tableSessions.$inferSelect | null = (await db.select().from(T.tableSessions)
    .where(and(eq(T.tableSessions.tableId, sessionTableId), inArray(T.tableSessions.status, ["open", "paid"])))
    .orderBy(desc(T.tableSessions.id)).limit(1))[0] ?? null;
  if (!session) {
    // A party that was moved keeps its phones working: their open page still
    // uses the old table's link, so follow the session's previous tables.
    const open = await db.select().from(T.tableSessions)
      .where(inArray(T.tableSessions.status, ["open", "paid"])).orderBy(desc(T.tableSessions.id));
    session = open.find((x) => J<number[]>(x.prevTableIds, []).includes(table.id)) ?? null;
    if (session) sessionTableId = session.tableId;
  }
  return { table, sessionTableId, session };
}

export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  await ensureSeeded();
  const { token } = await params;
  const deviceId = req.nextUrl.searchParams.get("deviceId") ?? "";
  const r = await getRestaurant();
  const res = await resolveTable(token);
  if (!res) return NextResponse.json({ error: "Table not found" }, { status: 404 });
  const db = getDb();
  if (deviceId) await db.insert(T.deviceScans).values({ restaurantId: r.id, deviceId, tableId: res.table.id, createdAt: now() });
  const label = await simpleLabel(res.sessionTableId);
  const base = {
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl, reviewUrl: r.reviewUrl, tipPresets: J<number[]>(r.tipPresets, [10, 15, 18, 20]) },
    table: { id: res.table.id, label: res.table.label },
    tableLabel: label,
    menu: await menuFull(r.id),
    splitAllowed: J<{ allowed: boolean }>(r.splitJson, { allowed: true }).allowed,
  };
  if (!res.session) return NextResponse.json({ ...base, session: null });
  const session = res.session;
  const myOrders = deviceId
    ? await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), eq(T.orders.deviceId, deviceId))).orderBy(desc(T.orders.id))
    : [];
  const allOrders = await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), inArray(T.orders.status, ["pending", "in_kitchen", "served", "completed"]))).orderBy(T.orders.id);
  const detailed = [];
  for (const o of allOrders) {
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    detailed.push({ ...o, flagsJson: undefined, items: items.map((i) => ({ ...i, modifiers: J(i.modifiersJson, []) })) });
  }
  const calls = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), inArray(T.waiterCalls.status, ["open", "acknowledged"])));
  const bill = await sessionBill(session.id);
  return NextResponse.json({
    ...base,
    session: { id: session.id, status: session.status, openedAt: session.openedAt },
    myOrders: myOrders.map((o) => ({ id: o.id, status: o.status, createdAt: o.createdAt, totalCents: o.subtotalCents + o.taxCents })),
    tableOrders: detailed,
    openCalls: calls.length,
    bill: { subtotalCents: bill.subtotalCents, taxCents: bill.taxCents, totalCents: bill.totalCents, paidCents: bill.paidCents, dueCents: bill.dueCents, perGuest: bill.perGuest, shares: bill.shares },
  });
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  await ensureSeeded();
  const { token } = await params;
  const body = await req.json().catch(() => ({}));
  const r = await getRestaurant();
  const res = await resolveTable(token);
  if (!res) return NextResponse.json({ error: "Table not found" }, { status: 404 });
  const db = getDb();
  const { session } = res;
  const action = body.action as string;

  if (!session && action !== "none") {
    return NextResponse.json({ error: "Ordering is closed — ask staff to start your table" }, { status: 403 });
  }

  if (action === "order") {
    if (!session) return NextResponse.json({ error: "No open session" }, { status: 403 });
    const deviceId = String(body.deviceId ?? "");
    const blocked = await db.select().from(T.blockedDevices).where(and(eq(T.blockedDevices.sessionId, session.id), eq(T.blockedDevices.deviceId, deviceId))).limit(1);
    if (blocked.length) return NextResponse.json({ error: "This phone has been blocked from ordering at this table. Please see staff." }, { status: 403 });
    const pendingMine = await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), eq(T.orders.deviceId, deviceId), eq(T.orders.status, "pending"))).limit(1);
    if (pendingMine.length) return NextResponse.json({ error: "You already have an order waiting for staff approval" }, { status: 429 });
    // soft flags (never auto-block)
    const flags: string[] = [];
    if (deviceId) {
      const scans = await db.select().from(T.deviceScans).where(and(eq(T.deviceScans.deviceId, deviceId), gte(T.deviceScans.createdAt, now() - 15 * 60 * 1000)));
      const distinct = new Set(scans.map((s) => s.tableId));
      if (distinct.size >= 3) flags.push(`This phone opened ${distinct.size} different tables' QR links in the last 15 minutes`);
      const joined = await db.select().from(T.sessionGuests).where(and(eq(T.sessionGuests.sessionId, session.id), eq(T.sessionGuests.deviceId, deviceId))).limit(1);
      if (!joined.length && now() - session.openedAt > 20 * 60 * 1000) flags.push("New phone joining late into this session");
    }
    if (typeof body.lat === "number" && typeof body.lng === "number" && r.perimeterLat && r.perimeterLng) {
      const d = haversineM(body.lat, body.lng, parseFloat(r.perimeterLat), parseFloat(r.perimeterLng));
      if (d > r.perimeterRadiusM) flags.push(`Phone appears to be outside the restaurant area (~${Math.round(d)} m away)`);
    }
    const guestName = String(body.guestName ?? "Guest").slice(0, 40) || "Guest";
    if (deviceId) {
      const joined = await db.select().from(T.sessionGuests).where(and(eq(T.sessionGuests.sessionId, session.id), eq(T.sessionGuests.deviceId, deviceId))).limit(1);
      if (!joined.length) await db.insert(T.sessionGuests).values({ sessionId: session.id, displayName: guestName, deviceId, createdAt: now() });
    }
    try {
      const order = await insertOrder({
        restaurant: r, sessionId: session.id, kind: "dinein", guestName, deviceId,
        idempotencyKey: String(body.idempotencyKey ?? `g-${now()}`), lines: body.items ?? [],
        flags, tableLabel: await simpleLabel(session.tableId),
      });
      return NextResponse.json({ order: { id: order.id, status: order.status } });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Order failed" }, { status: 400 });
    }
  }

  if (action === "call") {
    if (!session) return NextResponse.json({ error: "No open session" }, { status: 403 });
    const open = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), inArray(T.waiterCalls.status, ["open", "acknowledged"]))).limit(1);
    if (open.length) return NextResponse.json({ error: "Staff are already on their way" }, { status: 429 });
    const recent = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), gte(T.waiterCalls.createdAt, now() - 60 * 1000))).limit(1);
    if (recent.length) return NextResponse.json({ error: "Please wait a moment before calling again" }, { status: 429 });
    const [call] = await db.insert(T.waiterCalls).values({
      restaurantId: r.id, sessionId: session.id, tableLabel: await simpleLabel(session.tableId),
      reason: String(body.reason ?? "Help"), status: "open", createdAt: now(),
    }).returning();
    return NextResponse.json({ call: { id: call.id } });
  }

  if (action === "makeShares") {
    if (!session) return NextResponse.json({ error: "No open session" }, { status: 403 });
    if (!J<{ allowed: boolean }>(r.splitJson, { allowed: true }).allowed) return NextResponse.json({ error: "Split bill is turned off at this restaurant" }, { status: 403 });
    const bill = await sessionBill(session.id);
    const tipCents = Math.round((bill.subtotalCents * (Number(body.tipPercent ?? 0))) / 100);
    const totalDue = bill.dueCents + tipCents;
    const names: string[] = Array.isArray(body.names) && body.names.length ? body.names : Object.keys(bill.perGuest);
    if (!names.length) return NextResponse.json({ error: "Nothing to split yet" }, { status: 400 });
    const openExisting = bill.shares.filter((s) => s.status === "open");
    if (openExisting.length) return NextResponse.json({ shares: bill.shares });
    const per = Math.floor(totalDue / names.length);
    const shares = [];
    for (let i = 0; i < names.length; i++) {
      const amount = i === names.length - 1 ? totalDue - per * (names.length - 1) : per;
      const [sh] = await db.insert(T.paymentShares).values({
        sessionId: session.id, label: names[i], amountCents: amount,
        tipCents: Math.round(tipCents / names.length), status: "open", createdAt: now(),
      }).returning();
      shares.push(sh);
    }
    return NextResponse.json({ shares });
  }

  if (action === "pay") {
    if (!session) return NextResponse.json({ error: "No open session" }, { status: 403 });
    const idem = String(body.idempotencyKey ?? "");
    if (!idem) return NextResponse.json({ error: "Missing idempotency key" }, { status: 400 });
    const existingPay = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, idem)).limit(1);
    if (existingPay.length) return NextResponse.json({ payment: existingPay[0] });
    const bill = await sessionBill(session.id);
    let amount = 0, tip = 0, shareId: number | null = null;
    if (body.shareId) {
      const share = bill.shares.find((s) => s.id === Number(body.shareId));
      if (!share) return NextResponse.json({ error: "Share not found" }, { status: 404 });
      if (share.status !== "open") return NextResponse.json({ error: "That share is already settled" }, { status: 400 });
      amount = share.amountCents; tip = share.tipCents; shareId = share.id;
    } else {
      tip = Math.round((bill.subtotalCents * (Number(body.tipPercent ?? 0))) / 100);
      amount = bill.dueCents + tip;
    }
    if (amount <= 0) return NextResponse.json({ error: "Nothing due" }, { status: 400 });
    const method = body.method === "cash" ? "cash" : "card";
    if (method === "cash") {
      const [p] = await db.insert(T.payments).values({
        restaurantId: r.id, sessionId: session.id, provider: "cash", amountCents: amount, tipCents: tip,
        status: "pending_cash", idempotencyKey: idem, receiptEmail: body.receiptEmail ?? null, shareId, createdAt: now(),
      }).returning();
      return NextResponse.json({ payment: p, note: "Show this to staff — they confirm cash at the counter" });
    }
    const result = await createPayment({ amountCents: amount, method: "card", cardToken: body.cardToken });
    const [p] = await db.insert(T.payments).values({
      restaurantId: r.id, sessionId: session.id, provider: "sim-card", amountCents: amount, tipCents: tip,
      status: result.status, idempotencyKey: idem, receiptEmail: body.receiptEmail ?? null, shareId, createdAt: now(),
    }).returning();
    if (result.status === "succeeded" && shareId) {
      await db.update(T.paymentShares).set({ status: "paid", paymentId: p.id }).where(eq(T.paymentShares.id, shareId));
    }
    if (result.status === "succeeded" && !shareId) {
      // Full-bill payment settles any open shares too.
      await db.update(T.paymentShares).set({ status: "paid", paymentId: p.id })
        .where(and(eq(T.paymentShares.sessionId, session.id), eq(T.paymentShares.status, "open")));
    }
    if (result.status === "succeeded") {
      const b2 = await sessionBill(session.id);
      const sharesOpen = b2.shares.some((s) => s.status === "open");
      if (b2.dueCents <= 0 && !sharesOpen) await db.update(T.tableSessions).set({ status: "paid" }).where(eq(T.tableSessions.id, session.id));
    }
    return NextResponse.json({ payment: p, message: result.message });
  }

  if (action === "optin") {
    // Post-payment retention opt-in. Consent must be an explicit separate tick.
    if (body.consent !== true) return NextResponse.json({ error: "Consent is required to join" }, { status: 400 });
    const name = String(body.firstName ?? "").slice(0, 40);
    const contact = String(body.contact ?? "").slice(0, 80);
    if (!name || !contact) return NextResponse.json({ error: "Name and a phone or email are required" }, { status: 400 });
    const isEmail = contact.includes("@");
    const [g] = await db.insert(T.retentionGuests).values({
      restaurantId: r.id, firstName: name, phone: isEmail ? null : contact, email: isEmail ? contact : null,
      birthdayMonth: body.birthdayMonth ? Number(body.birthdayMonth) : null,
      birthdayDay: body.birthdayDay ? Number(body.birthdayDay) : null,
      consentAt: now(), pointsBalance: 0, createdAt: now(),
    }).returning();
    const code = `EO-${Math.random().toString(36).slice(2, 7).toUpperCase()}`;
    await db.insert(T.rewards).values({
      guestId: g.id, codeHash: sha(`reward:${code}`), offerText: "Free appetizer on your next visit",
      status: "issued", issuedAt: now(), expiresAt: now() + 14 * 24 * 3600 * 1000,
    });
    let earned = 0;
    if (session) {
      const bill = await sessionBill(session.id);
      earned = Math.floor(bill.paidCents / 100);
      if (earned > 0) {
        await db.insert(T.pointLedger).values({ guestId: g.id, delta: earned, reason: "earn", createdAt: now() });
        await db.update(T.retentionGuests).set({ pointsBalance: earned }).where(eq(T.retentionGuests.id, g.id));
      }
    }
    return NextResponse.json({ rewardCode: code, offerText: "Free appetizer on your next visit", expiresInDays: 14, pointsEarned: earned });
  }

  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
