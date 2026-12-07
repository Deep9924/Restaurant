import { eq, and } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { now } from "@/lib/core/time";
import { haversineM } from "@/lib/core/geo";
import { clientKey, tooManyHits } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { safeMessage } from "@/lib/api/errors";
import { getRestaurant, deliverySettingsFor, orderReviewModeFor } from "@/lib/services/restaurants";
import { menuFull } from "@/lib/services/menu";
import { insertOrder, priceCart } from "@/lib/services/orders";
import { createPayment } from "@/lib/services/payments";
import { simulatedQuotes, pickQuote, simulatedDistanceKm, guestFeeFor, type DeliverySettings } from "@/lib/services/delivery";
import { cached } from "@/lib/services/cache";

type RestaurantRow = typeof T.restaurants.$inferSelect;

export async function getWebView(rOverride?: RestaurantRow) {
  const r0 = rOverride ?? (await getRestaurant());
  // Whole tenant-site payload is public: memoize per (tenant version,
  // minute bucket) and report HIT/MISS for the X-Cache header (§26).
  return cached(`web:${r0.id}`, `tenant:${r0.id}`, 120000, () => buildWebView(r0));
}

async function buildWebView(r: RestaurantRow) {
  if (r.status === "suspended") {
    // Closed notice (scope §24): the tenant's site renders this state
    // instead of the menu. No ordering surface is reachable.
    return { suspended: true as const, restaurant: { name: r.name, slug: r.slug }, menu: [], tax: { gstBps: r.gstBps, pstBps: r.pstBps, liquorBps: r.liquorBps }, delivery: { radiusKm: 0, prepPaddingMin: 0 } };
  }
  return {
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl, logoUrl: r.logoUrl, themePreset: r.themePreset, slug: r.slug, orderReviewMode: orderReviewModeFor(r), assistantEnabled: r.assistantEnabled === 1, geo: r.perimeterLat && r.perimeterLng ? { lat: parseFloat(r.perimeterLat), lng: parseFloat(r.perimeterLng) } : null },
    menu: await menuFull(r.id),
    // Tax rates so the review sheet can show the exact amount before the
    // guest pays (the server re-prices authoritatively at submit anyway).
    tax: { gstBps: r.gstBps, pstBps: r.pstBps, liquorBps: r.liquorBps },
    delivery: { radiusKm: deliverySettingsFor(r).radiusKm, prepPaddingMin: deliverySettingsFor(r).prepPaddingMin },
  };
}

export async function getWebOrder(orderId: string, key: string, tenantId?: number): Promise<SvcResult> {
  // Order ids are sequential — reading an order requires the unguessable
  // key issued when it was placed (its idempotency key). The response is
  // whitelisted: no device ids, no delivery street address, no raw row,
  // and no courier/provider identity — routing is invisible to guests.
  const db = getDb();
  const o = (await db.select().from(T.orders).where(eq(T.orders.id, Number(orderId))).limit(1))[0];
  if (!o) return fail(404, "Order not found");
  // Tenant isolation: on a tenant site (or an explicit /site//embed
  // tenant), another tenant's order is not found here at all.
  if (tenantId !== undefined && o.restaurantId !== tenantId) return fail(404, "Order not found");
  if (!key || key !== o.idempotencyKey) {
    return fail(403, "That order link is missing its access key");
  }
  const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
  const dj = J<Record<string, unknown>>(o.deliveryJson, {});
  return ok({
    order: {
      id: o.id, status: o.status, awaitingPayment: o.status === "awaiting_payment", kind: o.kind, guestName: o.guestName, createdAt: o.createdAt,
      subtotalCents: o.subtotalCents, taxCents: o.taxCents, deliveryFeeCents: o.deliveryFeeCents,
      totalCents: o.subtotalCents + o.taxCents + o.deliveryFeeCents,
      delivery: {
        courierStatus: dj.courierStatus ?? null, trackingToken: dj.trackingToken ?? null,
        etaMin: dj.etaMin ?? null,
      },
      items: items.map((i) => ({ id: i.id, nameSnapshot: i.nameSnapshot, qty: i.qty, priceSnapshotCents: i.priceSnapshotCents, status: i.status })),
    },
  });
}

// Distance for a delivery address. When the guest picked an autocomplete
// suggestion we have real coordinates and measure from the restaurant;
// free-typed addresses fall back to the deterministic simulated distance.
function distanceFor(r: typeof T.restaurants.$inferSelect, body: Record<string, unknown>): number {
  const lat = body.lat, lng = body.lng;
  if (typeof lat === "number" && typeof lng === "number" && r.perimeterLat && r.perimeterLng) {
    return Math.round((haversineM(lat, lng, parseFloat(r.perimeterLat), parseFloat(r.perimeterLng)) / 1000) * 10) / 10;
  }
  return simulatedDistanceKm(String(body.address ?? ""));
}

// Server-side routing: quote every connected provider, pick the winner by
// the owner's routing mode. Only the outcome the guest needs (fee + ETA)
// ever leaves the server — never provider names or the quotes table.
function routeFor(body: Record<string, unknown>, r: typeof T.restaurants.$inferSelect, s: DeliverySettings) {
  const distanceKm = distanceFor(r, body);
  const chosen = pickQuote(simulatedQuotes(distanceKm, s), s);
  return { distanceKm, chosen };
}

/* ---- Pay-first plumbing ------------------------------------------------
   Website orders are created in `awaiting_payment`: no kitchen board and
   no staff approval list reads that status, so an unpaid website order
   can never be cooked or approved. Only a succeeded payment promotes it —
   to `in_kitchen` in auto review mode, or to `pending` (staff review) in
   manual mode. A failed or abandoned payment leaves the order parked in
   `awaiting_payment` forever; it simply never fires. */
type WebOrder = typeof T.orders.$inferSelect;

function webOrderView(o: WebOrder) {
  const dj = J<Record<string, unknown>>(o.deliveryJson, {});
  return {
    id: o.id, status: o.status, kind: o.kind,
    totalCents: o.subtotalCents + o.taxCents + o.deliveryFeeCents,
    accessKey: o.idempotencyKey,
    delivery: o.kind === "web-delivery"
      ? { courierStatus: dj.courierStatus ?? null, etaMin: dj.etaMin ?? null }
      : undefined,
  };
}

async function succeededPaymentFor(orderId: number) {
  const db = getDb();
  const rows = await db.select().from(T.payments)
    .where(and(eq(T.payments.orderId, orderId), eq(T.payments.status, "succeeded"))).limit(1);
  return rows[0] ?? null;
}

/** One payment attempt against a website order. Idempotent at the order
    level: once any attempt has succeeded, later calls return that success
    instead of charging again. Each attempt gets its own payment row (and
    its own idempotency key) so a declined card can be retried. */
async function attemptWebPayment(order: WebOrder, cardToken: string | undefined) {
  if (await succeededPaymentFor(order.id)) {
    return { status: "succeeded" as const, message: "Already paid" };
  }
  const db = getDb();
  const total = order.subtotalCents + order.taxCents + order.deliveryFeeCents;
  const prior = await db.select().from(T.payments).where(eq(T.payments.orderId, order.id));
  const pay = await createPayment({ amountCents: total, method: "card", cardToken });
  await db.insert(T.payments).values({
    restaurantId: order.restaurantId, sessionId: null, orderId: order.id, provider: "sim-card",
    amountCents: total, tipCents: 0, status: pay.status,
    idempotencyKey: `webpay-${order.idempotencyKey}-${prior.length + 1}`, createdAt: Date.now(),
  });
  return pay;
}

/** Move a paid website order out of `awaiting_payment` into the live flow:
    straight to the kitchen in auto mode, or to staff review in manual. */
async function promoteWebOrder(order: WebOrder, mode: "auto" | "manual") {
  const db = getDb();
  const next = mode === "manual" ? "pending" : "in_kitchen";
  await db.update(T.orders).set({ status: next, approvedAt: now() }).where(eq(T.orders.id, order.id));
  return { ...order, status: next };
}

export async function webAction(req: { headers: Headers }, body: Record<string, unknown>, rOverride?: RestaurantRow): Promise<SvcResult> {
  const r = rOverride ?? (await getRestaurant());
  const s = deliverySettingsFor(r);
  if (body.action === "quote") {
    const address = String(body.address ?? "");
    if (!address && typeof body.lat !== "number") return fail(400, "Enter a delivery address");
    const { distanceKm, chosen } = routeFor(body, r, s);
    if (!chosen) return ok({ simulated: true, available: false, distanceKm });
    // Display-only fee: the subtotal the client reports is used so the
    // free-over threshold shows correctly; the order action recomputes
    // the fee from the priced cart, which is authoritative.
    const displaySubtotal = Number.isFinite(Number(body.subtotalCents)) ? Math.max(0, Math.round(Number(body.subtotalCents))) : 0;
    return ok({
      simulated: true, available: true, distanceKm,
      deliveryFeeCents: guestFeeFor(chosen.feeCents, displaySubtotal, s),
      etaMin: chosen.etaMin,
    });
  }
  if (body.action === "order") {
    if (tooManyHits(`weborder:${clientKey(req)}`, 20, 10 * 60 * 1000)) {
      return fail(429, "Too many orders in a short time — wait a moment");
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return fail(400, "That order looks wrong — please rebuild it and try again");
    }
    const kind = body.mode === "delivery" ? "web-delivery" : "web-pickup";
    let fee = 0, courierCost = 0, provider: string | null = null, dj: Record<string, unknown> = {};
    try {
      if (kind === "web-delivery") {
        const address = String(body.address ?? "");
        const { distanceKm, chosen } = routeFor(body, r, s);
        if (!chosen) return fail(400, "No courier covers that address right now — pickup is available instead");
        // Authoritative fee: price the cart first so the fee mode
        // (pass / flat / absorb / free-over) applies to the real subtotal.
        const priced = await priceCart(r.id, (body.items ?? []) as never, false);
        const pricedSubtotal = priced.reduce((a, p) => a + p.unitCents * p.qty, 0);
        provider = chosen.provider;
        courierCost = chosen.feeCents;
        fee = guestFeeFor(chosen.feeCents, pricedSubtotal, s);
        dj = { address, distanceKm, chosenProvider: chosen.provider, chosenLabel: chosen.label, courierFeeCents: chosen.feeCents, etaMin: chosen.etaMin, courierStatus: "awaiting kitchen", simulated: true };
      }
      // Pay-first: the order is created in `awaiting_payment`, where the
      // kitchen cannot see it. It only enters the live flow once the
      // payment below succeeds.
      let order = await insertOrder({
        restaurant: r, sessionId: null, kind, guestName: String(body.guestName ?? "Website guest").slice(0, 40),
        idempotencyKey: String(body.idempotencyKey ?? `web-${Date.now()}`), lines: (body.items ?? []) as never,
        tableLabel: kind === "web-delivery" ? "Delivery" : "Pickup",
        deliveryFeeCents: fee, courierCostCents: courierCost, deliveryProvider: provider, deliveryJson: JSON.stringify(dj),
        awaitingPayment: true,
        enforceRequired: false,
      });
      if (order.status !== "awaiting_payment") {
        // Idempotent replay of an order that already made it through
        // payment — hand back its current state, never charge again.
        return ok({ order: webOrderView(order) });
      }
      if (await succeededPaymentFor(order.id)) {
        order = await promoteWebOrder(order, orderReviewModeFor(r));
        return ok({ order: webOrderView(order) });
      }
      if (typeof body.cardToken !== "string") {
        // No payment attempted yet — the guest pays via the `pay` action.
        return ok({ order: webOrderView(order) });
      }
      const pay = await attemptWebPayment(order, body.cardToken);
      if (pay.status !== "succeeded") {
        // The order stays parked in `awaiting_payment` — invisible to the
        // kitchen — and the response carries it so the guest can retry
        // paying (via the `pay` action) instead of re-ordering.
        return { status: 402, body: { error: pay.message, order: webOrderView(order) } };
      }
      order = await promoteWebOrder(order, orderReviewModeFor(r));
      return ok({ order: webOrderView(order) });
    } catch (e) {
      return fail(400, safeMessage(e, "Order failed"));
    }
  }
  if (body.action === "pay") {
    // Completing (or retrying) payment for an order that is parked in
    // `awaiting_payment`. Possession of the order's access key — the same
    // unguessable key that guards order reads — is the authorisation.
    if (tooManyHits(`webpay:${clientKey(req)}`, 20, 10 * 60 * 1000)) {
      return fail(429, "Too many payment attempts — wait a moment");
    }
    const db = getDb();
    const order = (await db.select().from(T.orders).where(eq(T.orders.id, Number(body.orderId))).limit(1))[0];
    if (!order || order.restaurantId !== r.id) return fail(404, "Order not found");
    if (!body.key || String(body.key) !== order.idempotencyKey) {
      return fail(403, "That order link is missing its access key");
    }
    if (!order.kind.startsWith("web-")) return fail(400, "That order is not a website order");
    if (order.status !== "awaiting_payment") {
      // Already paid and promoted (or finished) — idempotent no-op.
      return ok({ order: webOrderView(order) });
    }
    try {
      const pay = await attemptWebPayment(order, body.cardToken as string | undefined);
      if (pay.status !== "succeeded") {
        return { status: 402, body: { error: pay.message, order: webOrderView(order) } };
      }
      const promoted = await promoteWebOrder(order, orderReviewModeFor(r));
      return ok({ order: webOrderView(promoted) });
    } catch (e) {
      return fail(400, safeMessage(e, "Payment failed"));
    }
  }
  return fail(400, "Unknown action");
}
