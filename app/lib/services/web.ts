import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db/client";
import * as T from "@/lib/db/schema";
import { J } from "@/lib/core/json";
import { clientKey, tooManyHits } from "@/lib/api/ratelimit";
import { ok, fail, type SvcResult } from "@/lib/api/respond";
import { safeMessage } from "@/lib/api/errors";
import { getRestaurant, deliverySettingsFor } from "@/lib/services/restaurants";
import { menuFull } from "@/lib/services/menu";
import { insertOrder } from "@/lib/services/orders";
import { createPayment } from "@/lib/services/payments";
import { simulatedQuotes, pickQuote, simulatedDistanceKm } from "@/lib/services/delivery";

export async function getWebView() {
  const r = await getRestaurant();
  return {
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl },
    menu: await menuFull(r.id),
    delivery: deliverySettingsFor(r),
  };
}

export async function getWebOrder(orderId: string, key: string): Promise<SvcResult> {
  // Order ids are sequential — reading an order requires the unguessable
  // key issued when it was placed (its idempotency key). The response is
  // whitelisted: no device ids, no delivery street address, no raw row.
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
        chosenLabel: dj.chosenLabel ?? null, etaMin: dj.etaMin ?? null,
      },
      items: items.map((i) => ({ id: i.id, nameSnapshot: i.nameSnapshot, qty: i.qty, priceSnapshotCents: i.priceSnapshotCents, status: i.status })),
    },
  });
}

export async function webAction(req: { headers: Headers }, body: Record<string, unknown>): Promise<SvcResult> {
  const r = await getRestaurant();
  const s = deliverySettingsFor(r);
  if (body.action === "quote") {
    const address = String(body.address ?? "");
    if (!address) return fail(400, "Enter a delivery address");
    const distanceKm = simulatedDistanceKm(address);
    const quotes = simulatedQuotes(distanceKm, s);
    const chosen = pickQuote(quotes, s);
    return ok({ simulated: true, distanceKm, quotes, chosen });
  }
  if (body.action === "order") {
    if (tooManyHits(`weborder:${clientKey(req)}`, 20, 10 * 60 * 1000)) {
      return fail(429, "Too many orders in a short time — wait a moment");
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return fail(400, "That order looks wrong — please rebuild it and try again");
    }
    const kind = body.mode === "delivery" ? "web-delivery" : "web-pickup";
    let fee = 0, provider: string | null = null, dj: Record<string, unknown> = {};
    if (kind === "web-delivery") {
      const address = String(body.address ?? "");
      const distanceKm = simulatedDistanceKm(address);
      const quotes = simulatedQuotes(distanceKm, s);
      const chosen = pickQuote(quotes, s);
      if (!chosen) return fail(400, "No courier covers that address right now — pickup is available instead");
      provider = chosen.provider;
      fee = s.feePayer === "restaurant" ? 0 : s.feePayer === "split" ? Math.round(chosen.feeCents / 2) : chosen.feeCents;
      dj = { address, distanceKm, quotes, chosenProvider: chosen.provider, chosenLabel: chosen.label, courierFeeCents: chosen.feeCents, etaMin: chosen.etaMin, courierStatus: "awaiting kitchen", simulated: true };
    }
    try {
      const db = getDb();
      const order = await insertOrder({
        restaurant: r, sessionId: null, kind, guestName: String(body.guestName ?? "Website guest").slice(0, 40),
        idempotencyKey: String(body.idempotencyKey ?? `web-${Date.now()}`), lines: (body.items ?? []) as never,
        tableLabel: kind === "web-delivery" ? "Delivery" : "Pickup",
        deliveryFeeCents: fee, deliveryProvider: provider, deliveryJson: JSON.stringify(dj),
        enforceRequired: false,
      });
      const total = order.subtotalCents + order.taxCents + fee;
      // Simulated card payment for the website order (food + delivery fee).
      // Idempotent: a retried submit replays the original payment result
      // instead of inserting a second payment row.
      const payKey = `webpay-${order.idempotencyKey}`;
      const existingPay = await db.select().from(T.payments).where(eq(T.payments.idempotencyKey, payKey)).limit(1);
      if (existingPay.length) {
        if (existingPay[0].status !== "succeeded") return fail(402, "That card was declined (simulated). Try another card.");
        return ok({ order: { id: order.id, status: order.status, totalCents: total, delivery: dj, accessKey: order.idempotencyKey } });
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
      return ok({ order: { id: order.id, status: order.status, totalCents: total, delivery: dj, accessKey: order.idempotencyKey } });
    } catch (e) {
      return fail(400, safeMessage(e, "Order failed"));
    }
  }
  return fail(400, "Unknown action");
}
