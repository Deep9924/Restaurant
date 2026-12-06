import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { haversineM } from "@/lib/core/geo";
import { clientKey, tooManyHits } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { safeMessage } from "@/lib/api/errors";
import { getRestaurant, deliverySettingsFor, orderReviewModeFor } from "@/lib/services/restaurants";
import { menuFull } from "@/lib/services/menu";
import { insertOrder, priceCart } from "@/lib/services/orders";
import { createPayment } from "@/lib/services/payments";
import { simulatedQuotes, pickQuote, simulatedDistanceKm, guestFeeFor, type DeliverySettings } from "@/lib/services/delivery";

export async function getWebView() {
  const r = await getRestaurant();
  return {
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl, orderReviewMode: orderReviewModeFor(r), geo: r.perimeterLat && r.perimeterLng ? { lat: parseFloat(r.perimeterLat), lng: parseFloat(r.perimeterLng) } : null },
    menu: await menuFull(r.id),
    delivery: { radiusKm: deliverySettingsFor(r).radiusKm },
  };
}

export async function getWebOrder(orderId: string, key: string): Promise<SvcResult> {
  // Order ids are sequential — reading an order requires the unguessable
  // key issued when it was placed (its idempotency key). The response is
  // whitelisted: no device ids, no delivery street address, no raw row,
  // and no courier/provider identity — routing is invisible to guests.
  const db = getDb();
  const o = (await db.select().from(T.orders).where(eq(T.orders.id, Number(orderId))).limit(1))[0];
  if (!o) return fail(404, "Order not found");
  if (!key || key !== o.idempotencyKey) {
    return fail(403, "That order link is missing its access key");
  }
  const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
  const dj = J<Record<string, unknown>>(o.deliveryJson, {});
  return ok({
    order: {
      id: o.id, status: o.status, kind: o.kind, guestName: o.guestName, createdAt: o.createdAt,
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

export async function webAction(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const r = await getRestaurant();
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
      const db = getDb();
      const order = await insertOrder({
        restaurant: r, sessionId: null, kind, guestName: String(body.guestName ?? "Website guest").slice(0, 40),
        idempotencyKey: String(body.idempotencyKey ?? `web-${Date.now()}`), lines: (body.items ?? []) as never,
        tableLabel: kind === "web-delivery" ? "Delivery" : "Pickup",
        deliveryFeeCents: fee, courierCostCents: courierCost, deliveryProvider: provider, deliveryJson: JSON.stringify(dj),
        autoAccept: orderReviewModeFor(r) === "auto",
        enforceRequired: false,
      });
      const total = order.subtotalCents + order.taxCents + fee;
      // Simulated card payment for the website order (food + delivery fee).
      // Idempotent: a retried submit replays the original payment result
      // instead of inserting a second payment row.
      const payKey = `webpay-${order.idempotencyKey}`;
      const guestDelivery = kind === "web-delivery" ? { courierStatus: dj.courierStatus, etaMin: dj.etaMin } : undefined;
      const existingPay = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, payKey)).limit(1);
      if (existingPay.length) {
        if (existingPay[0].status !== "succeeded") return fail(402, "That card was declined (simulated). Try another card.");
        return ok({ order: { id: order.id, status: order.status, totalCents: total, delivery: guestDelivery, accessKey: order.idempotencyKey } });
      }
      const pay = await createPayment({ amountCents: total, method: "card", cardToken: body.cardToken as string | undefined });
      await db.insert(T.payments).values({
        restaurantId: r.id, sessionId: null, orderId: order.id, provider: "sim-card",
        amountCents: total, tipCents: 0, status: pay.status,
        idempotencyKey: payKey, createdAt: Date.now(),
      });
      if (pay.status !== "succeeded") {
        // Never leave an unpaid website order in the kitchen queue.
        await db.update(T.orders).set({ status: "rejected" }).where(eq(T.orders.id, order.id));
        return fail(402, pay.message);
      }
      return ok({ order: { id: order.id, status: order.status, totalCents: total, delivery: guestDelivery, accessKey: order.idempotencyKey } });
    } catch (e) {
      return fail(400, safeMessage(e, "Order failed"));
    }
  }
  return fail(400, "Unknown action");
}
