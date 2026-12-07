import { eq, and, inArray, gte, desc } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { now } from "@/lib/core/time";
import { haversineM } from "@/lib/core/geo";
import { sha, rewardCode } from "@/lib/core/crypto";
import { validTipPercent } from "@/lib/core/validation";
import { tooManyHits } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { publicError } from "@/lib/api/errors";
import { restaurantById, orderReviewModeFor } from "@/lib/services/restaurants";
import { resolveTenant } from "@/lib/services/tenancy";
import { menuFull } from "@/lib/services/menu";
import { insertOrder } from "@/lib/services/orders";
import { sessionBill, simpleLabel } from "@/lib/services/sessions";
import { createPayment } from "@/lib/services/payments";

async function resolveTable(token: string) {
  const db = getDb();
  const table = (await db.select().from(T.diningTables).where(eq(T.diningTables.qrToken, token)).limit(1))[0];
  if (!table || table.active !== 1) return null;
  // If this table is a non-primary member of a group, its session lives on the primary.
  let sessionTableId = table.id;
  if (table.groupId) {
    const g = (await db.select().from(T.tableGroups).where(eq(T.tableGroups.id, table.groupId)).limit(1))[0];
    if (g) sessionTableId = g.primaryTableId;
  }
  // Sessions expire: an expired session no longer opens ordering (the scope
  // rule is "open AND unexpired"), though staff can still see and close it.
  const live = (s: typeof T.tableSessions.$inferSelect | null | undefined) => (s && s.expiresAt > now() ? s : null);
  let session = live((await db.select().from(T.tableSessions)
    .where(and(eq(T.tableSessions.tableId, sessionTableId), inArray(T.tableSessions.status, ["open", "paid"])))
    .orderBy(desc(T.tableSessions.id)).limit(1))[0]);
  if (!session) {
    // A party that was moved keeps its phones working: their open page still
    // uses the old table's link, so follow the session's previous tables.
    const open = await db.select().from(T.tableSessions)
      .where(inArray(T.tableSessions.status, ["open", "paid"])).orderBy(desc(T.tableSessions.id));
    session = live(open.find((x) => J<number[]>(x.prevTableIds, []).includes(table.id)));
    if (session) sessionTableId = session.tableId;
  }
  return { table, sessionTableId, session };
}

/** The table decides which restaurant a guest page belongs to (the QR is
    printed for that restaurant). On a tenant host (subdomain / custom
    domain), a table from a different tenant reads as not found — one
    tenant's QR links never resolve on another tenant's site. */
async function tableRestaurant(res: { table: typeof T.diningTables.$inferSelect }) {
  const t = await resolveTenant();
  if (t.via !== "platform" && (!t.tenant || t.tenant.id !== res.table.restaurantId)) return null;
  return restaurantById(res.table.restaurantId);
}

export async function getGuestView(token: string, deviceId: string): Promise<SvcResult> {
  const res = await resolveTable(token);
  if (!res) return fail(404, "Table not found");
  const r = await tableRestaurant(res);
  if (!r) return fail(404, "Table not found");
  if (r.status === "suspended") return fail(403, "This restaurant is currently closed — please check back soon");
  const db = getDb();
  if (deviceId) await db.insert(T.deviceScans).values({ restaurantId: r.id, deviceId, tableId: res.table.id, createdAt: now() });
  const label = await simpleLabel(res.sessionTableId);
  const base = {
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl, logoUrl: r.logoUrl, themePreset: r.themePreset, reviewUrl: r.reviewUrl, assistantEnabled: r.assistantEnabled === 1, tipPresets: J<number[]>(r.tipPresets, [10, 15, 18, 20]), orderReviewMode: orderReviewModeFor(r) },
    table: { id: res.table.id, label: res.table.label },
    tableLabel: label,
    menu: await menuFull(r.id),
    splitAllowed: J<{ allowed: boolean }>(r.splitJson, { allowed: true }).allowed,
  };
  if (!res.session) return ok({ ...base, session: null });
  const session = res.session;
  const myOrders = deviceId
    ? await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), eq(T.orders.deviceId, deviceId))).orderBy(desc(T.orders.id))
    : [];
  const allOrders = await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), inArray(T.orders.status, ["pending", "in_kitchen", "served", "completed"]))).orderBy(T.orders.id);
  const detailed = [];
  for (const o of allOrders) {
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    // Whitelisted fields only: the raw order row carries other guests'
    // deviceIds and internal ids, which no guest should receive.
    detailed.push({
      id: o.id, guestName: o.guestName, status: o.status, kind: o.kind, createdAt: o.createdAt,
      subtotalCents: o.subtotalCents, taxCents: o.taxCents,
      items: items.map((i) => ({
        id: i.id, menuItemId: i.menuItemId, nameSnapshot: i.nameSnapshot, qty: i.qty,
        priceSnapshotCents: i.priceSnapshotCents, status: i.status, modifiers: J(i.modifiersJson, []),
      })),
    });
  }
  const calls = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), inArray(T.waiterCalls.status, ["open", "acknowledged"])));
  const bill = await sessionBill(session.id);
  return ok({
    ...base,
    session: { id: session.id, status: session.status, openedAt: session.openedAt },
    myOrders: myOrders.map((o) => ({ id: o.id, status: o.status, createdAt: o.createdAt, totalCents: o.subtotalCents + o.taxCents })),
    tableOrders: detailed,
    openCalls: calls.length,
    bill: { subtotalCents: bill.subtotalCents, taxCents: bill.taxCents, totalCents: bill.totalCents, paidCents: bill.paidCents, dueCents: bill.dueCents, perGuest: bill.perGuest, shares: bill.shares },
  });
}

export async function guestAction(token: string, body: Record<string, unknown>): Promise<SvcResult> {
  const res = await resolveTable(token);
  if (!res) return fail(404, "Table not found");
  const r = await tableRestaurant(res);
  if (!r) return fail(404, "Table not found");
  if (r.status === "suspended") return fail(403, "This restaurant is currently closed — please check back soon");
  const db = getDb();
  const { session } = res;
  const action = body.action as string;

  if (!session && action !== "none") {
    return fail(403, "Ordering is closed — ask staff to start your table");
  }

  if (action === "order") {
    if (!session) return fail(403, "No open session");
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return fail(400, "That order looks wrong — please rebuild it and try again");
    }
    // Flood brake per session (the per-device pending rule alone is keyed to
    // a guest-chosen deviceId, which can be rotated).
    if (tooManyHits(`ordersub:${session.id}`, 40, 10 * 60 * 1000)) {
      return fail(429, "This table is ordering very fast — give it a moment");
    }
    const deviceId = String(body.deviceId ?? "");
    const blocked = await db.select().from(T.blockedDevices).where(and(eq(T.blockedDevices.sessionId, session.id), eq(T.blockedDevices.deviceId, deviceId))).limit(1);
    if (blocked.length) return fail(403, "This phone has been blocked from ordering at this table. Please see staff.");
    // Order review is an owner setting. Manual: orders wait for staff
    // approval and one pending order per phone applies. Auto (default):
    // orders fire straight to the kitchen, so there is no pending state
    // to hold a phone to — blocking and rate limits still apply.
    const reviewMode = orderReviewModeFor(r);
    if (reviewMode === "manual") {
      const pendingMine = await db.select().from(T.orders).where(and(eq(T.orders.sessionId, session.id), eq(T.orders.deviceId, deviceId), eq(T.orders.status, "pending"))).limit(1);
      if (pendingMine.length) return fail(429, "You already have an order waiting for staff approval");
    }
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
        idempotencyKey: String(body.idempotencyKey ?? `g-${now()}`), lines: (body.items ?? []) as never,
        flags, tableLabel: await simpleLabel(session.tableId),
        autoAccept: reviewMode === "auto",
      });
      return ok({ order: { id: order.id, status: order.status } });
    } catch (e) {
      return fail(400, publicError(e));
    }
  }

  if (action === "call") {
    if (!session) return fail(403, "No open session");
    const open = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), inArray(T.waiterCalls.status, ["open", "acknowledged"]))).limit(1);
    if (open.length) return fail(429, "Staff are already on their way");
    const recent = await db.select().from(T.waiterCalls).where(and(eq(T.waiterCalls.sessionId, session.id), gte(T.waiterCalls.createdAt, now() - 60 * 1000))).limit(1);
    if (recent.length) return fail(429, "Please wait a moment before calling again");
    const [call] = await db.insert(T.waiterCalls).values({
      restaurantId: r.id, sessionId: session.id, tableLabel: await simpleLabel(session.tableId),
      reason: String(body.reason ?? "Help"), status: "open", createdAt: now(),
    }).returning();
    return ok({ call: { id: call.id } });
  }

  if (action === "makeShares") {
    if (!session) return fail(403, "No open session");
    if (!J<{ allowed: boolean }>(r.splitJson, { allowed: true }).allowed) return fail(403, "Split bill is turned off at this restaurant");
    const tipPct = validTipPercent(body.tipPercent);
    if (tipPct === null) return fail(400, "Tip must be between 0% and 100%");
    const bill = await sessionBill(session.id);
    const tipCents = Math.round((bill.subtotalCents * tipPct) / 100);
    const totalDue = bill.dueCents + tipCents;
    const rawNames: unknown[] = Array.isArray(body.names) && body.names.length ? body.names : Object.keys(bill.perGuest);
    const names: string[] = rawNames.slice(0, 20).map((n) => String(n).slice(0, 40)).filter(Boolean);
    if (!names.length) return fail(400, "Nothing to split yet");
    const openExisting = bill.shares.filter((s) => s.status === "open");
    if (openExisting.length) return ok({ shares: bill.shares });
    const per = Math.floor(totalDue / names.length);
    const perTip = Math.floor(tipCents / names.length);
    const shares = [];
    for (let i = 0; i < names.length; i++) {
      const last = i === names.length - 1;
      // Both the amount and the tip give their rounding remainder to the
      // last share, so the shares always sum exactly to the bill + tip.
      const amount = last ? totalDue - per * (names.length - 1) : per;
      const shareTip = last ? tipCents - perTip * (names.length - 1) : perTip;
      const [sh] = await db.insert(T.paymentShares).values({
        sessionId: session.id, label: names[i], amountCents: amount,
        tipCents: shareTip, status: "open", createdAt: now(),
      }).returning();
      shares.push(sh);
    }
    return ok({ shares });
  }

  if (action === "pay") {
    if (!session) return fail(403, "No open session");
    const idem = String(body.idempotencyKey ?? "");
    if (!idem) return fail(400, "Missing idempotency key");
    const existingPay = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, idem)).limit(1);
    if (existingPay.length) return ok({ payment: existingPay[0] });
    const bill = await sessionBill(session.id);
    let amount = 0, tip = 0, shareId: number | null = null;
    if (body.shareId) {
      const share = bill.shares.find((s) => s.id === Number(body.shareId));
      if (!share) return fail(404, "Share not found");
      if (share.status !== "open") return fail(400, "That share is already settled");
      amount = share.amountCents; tip = share.tipCents; shareId = share.id;
    } else {
      const tipPct = validTipPercent(body.tipPercent);
      if (tipPct === null) return fail(400, "Tip must be between 0% and 100%");
      tip = Math.round((bill.subtotalCents * tipPct) / 100);
      amount = bill.dueCents + tip;
    }
    if (amount <= 0) return fail(400, "Nothing due");
    const method = body.method === "cash" ? "cash" : "card";
    if (method === "cash") {
      const [p] = await db.insert(T.payments).values({
        restaurantId: r.id, sessionId: session.id, provider: "cash", amountCents: amount, tipCents: tip,
        status: "pending_cash", idempotencyKey: idem, receiptEmail: (body.receiptEmail as string) ?? null, shareId, createdAt: now(),
      }).returning();
      return ok({ payment: p, note: "Show this to staff — they confirm cash at the counter" });
    }
    const result = await createPayment({ amountCents: amount, method: "card", cardToken: body.cardToken as string | undefined });
    const [p] = await db.insert(T.payments).values({
      restaurantId: r.id, sessionId: session.id, provider: "sim-card", amountCents: amount, tipCents: tip,
      status: result.status, idempotencyKey: idem, receiptEmail: (body.receiptEmail as string) ?? null, shareId, createdAt: now(),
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
    return ok({ payment: p, message: result.message });
  }

  if (action === "optin") {
    // Post-payment retention opt-in. Consent must be an explicit separate
    // tick, the session must actually have been paid, one guest record per
    // contact per restaurant, one outstanding reward per guest, and points
    // are credited at most once per session — otherwise a photographed QR
    // becomes a free-appetizer farm.
    if (body.consent !== true) return fail(400, "Consent is required to join");
    if (!session) return fail(403, "No open session");
    const name = String(body.firstName ?? "").slice(0, 40);
    const contact = String(body.contact ?? "").slice(0, 80);
    if (!name || !contact) return fail(400, "Name and a phone or email are required");
    const bm = body.birthdayMonth ? Number(body.birthdayMonth) : null;
    const bd = body.birthdayDay ? Number(body.birthdayDay) : null;
    if ((bm !== null && (!Number.isInteger(bm) || bm < 1 || bm > 12)) || (bd !== null && (!Number.isInteger(bd) || bd < 1 || bd > 31))) {
      return fail(400, "That birthday doesn't look right");
    }
    const paidRows = await db.select().from(T.payments)
      .where(and(eq(T.payments.sessionId, session.id), eq(T.payments.status, "succeeded"))).limit(1);
    if (session.status !== "paid" && !paidRows.length) {
      return fail(400, "Rewards are offered once the bill is paid");
    }
    const isEmail = contact.includes("@");
    const existingGuests = await db.select().from(T.retentionGuests).where(eq(T.retentionGuests.restaurantId, r.id));
    let g = existingGuests.find((x) => (isEmail ? x.email : x.phone) === contact);
    if (!g) {
      [g] = await db.insert(T.retentionGuests).values({
        restaurantId: r.id, firstName: name, phone: isEmail ? null : contact, email: isEmail ? contact : null,
        birthdayMonth: bm, birthdayDay: bd,
        consentAt: now(), pointsBalance: 0, createdAt: now(),
      }).returning();
    }
    const outstanding = await db.select().from(T.rewards)
      .where(and(eq(T.rewards.guestId, g.id), eq(T.rewards.status, "issued"))).limit(1);
    if (outstanding.length) {
      return fail(409, "This contact already has a reward waiting for its next visit");
    }
    const code = rewardCode();
    await db.insert(T.rewards).values({
      guestId: g.id, codeHash: sha(`reward:${code}`), offerText: "Free appetizer on your next visit",
      status: "issued", issuedAt: now(), expiresAt: now() + 14 * 24 * 3600 * 1000,
    });
    let earned = 0;
    const earnKey = `earn:session:${session.id}`;
    const alreadyCredited = await db.select().from(T.pointLedger).where(eq(T.pointLedger.reason, earnKey)).limit(1);
    if (!alreadyCredited.length) {
      const bill = await sessionBill(session.id);
      earned = Math.floor(bill.paidCents / 100);
      if (earned > 0) {
        await db.insert(T.pointLedger).values({ guestId: g.id, delta: earned, reason: earnKey, createdAt: now() });
        await db.update(T.retentionGuests).set({ pointsBalance: g.pointsBalance + earned }).where(eq(T.retentionGuests.id, g.id));
      }
    }
    return ok({ rewardCode: code, offerText: "Free appetizer on your next visit", expiresInDays: 14, pointsEarned: earned });
  }

  return fail(400, "Unknown action");
}
