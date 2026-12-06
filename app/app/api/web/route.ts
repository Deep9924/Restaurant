import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, defaultDelivery, simulatedQuotes, pickQuote, simulatedDistanceKm, type DeliverySettings } from "@/lib/core";
import { clientKey, tooManyHits } from "@/lib/ratelimit";
import { getRestaurant, menuFull, insertOrder } from "@/lib/service";
import { createPayment } from "@/lib/payments";

function settings(r: typeof T.restaurants.$inferSelect): DeliverySettings {
  const d = defaultDelivery();
  const stored = J<Partial<DeliverySettings>>(r.deliveryJson, {});
  return { ...d, ...stored, providers: { ...d.providers, ...(stored.providers ?? {}) } };
}

export async function GET(req: NextRequest) {
  await ensureSeeded();
  const r = await getRestaurant();
  const orderId = req.nextUrl.searchParams.get("orderId");
  if (orderId) {
    // Order ids are sequential — reading an order requires the unguessable
    // key issued when it was placed (its idempotency key). The response is
    // whitelisted: no device ids, no delivery street address, no raw row.
    const key = req.nextUrl.searchParams.get("key") ?? "";
    const db = getDb();
    const o = (await db.select().from(T.orders).where(eq(T.orders.id, Number(orderId))).limit(1))[0];
    if (!o) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (!key || key !== o.idempotencyKey) {
      return NextResponse.json({ error: "That order link is missing its access key" }, { status: 403 });
    }
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    const dj = J<Record<string, unknown>>(o.deliveryJson, {});
    return NextResponse.json({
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
  return NextResponse.json({
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl },
    menu: await menuFull(r.id),
    delivery: settings(r),
  });
}

export async function POST(req: NextRequest) {
  try {
    return await postInner(req);
  } catch (e) {
    console.error("web POST failed", e);
    return NextResponse.json({ error: "Something went wrong" }, { status: 500 });
  }
}

async function postInner(req: NextRequest) {
  await ensureSeeded();
  const r = await getRestaurant();
  const s = settings(r);
  const body = await req.json().catch(() => ({}));
  if (body.action === "quote") {
    const address = String(body.address ?? "");
    if (!address) return NextResponse.json({ error: "Enter a delivery address" }, { status: 400 });
    const distanceKm = simulatedDistanceKm(address);
    const quotes = simulatedQuotes(distanceKm, s);
    const chosen = pickQuote(quotes, s);
    return NextResponse.json({ simulated: true, distanceKm, quotes, chosen });
  }
  if (body.action === "order") {
    if (tooManyHits(`weborder:${clientKey(req)}`, 20, 10 * 60 * 1000)) {
      return NextResponse.json({ error: "Too many orders in a short time — wait a moment" }, { status: 429 });
    }
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 50) {
      return NextResponse.json({ error: "That order looks wrong — please rebuild it and try again" }, { status: 400 });
    }
    const kind = body.mode === "delivery" ? "web-delivery" : "web-pickup";
    let fee = 0, provider: string | null = null, dj: Record<string, unknown> = {};
    if (kind === "web-delivery") {
      const address = String(body.address ?? "");
      const distanceKm = simulatedDistanceKm(address);
      const quotes = simulatedQuotes(distanceKm, s);
      const chosen = pickQuote(quotes, s);
      if (!chosen) return NextResponse.json({ error: "No courier covers that address right now — pickup is available instead" }, { status: 400 });
      provider = chosen.provider;
      fee = s.feePayer === "restaurant" ? 0 : s.feePayer === "split" ? Math.round(chosen.feeCents / 2) : chosen.feeCents;
      dj = { address, distanceKm, quotes, chosenProvider: chosen.provider, chosenLabel: chosen.label, courierFeeCents: chosen.feeCents, etaMin: chosen.etaMin, courierStatus: "awaiting kitchen", simulated: true };
    }
    try {
      const db = getDb();
      const order = await insertOrder({
        restaurant: r, sessionId: null, kind, guestName: String(body.guestName ?? "Website guest").slice(0, 40),
        idempotencyKey: String(body.idempotencyKey ?? `web-${Date.now()}`), lines: body.items ?? [],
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
        if (existingPay[0].status !== "succeeded") return NextResponse.json({ error: "That card was declined (simulated). Try another card." }, { status: 402 });
        return NextResponse.json({ order: { id: order.id, status: order.status, totalCents: total, delivery: dj, accessKey: order.idempotencyKey } });
      }
      const pay = await createPayment({ amountCents: total, method: "card", cardToken: body.cardToken });
      await db.insert(T.payments).values({
        restaurantId: r.id, sessionId: null, orderId: order.id, provider: "sim-card",
        amountCents: total, tipCents: 0, status: pay.status,
        idempotencyKey: payKey, createdAt: Date.now(),
      });
      if (pay.status !== "succeeded") {
        // Never leave an unpaid website order in the kitchen queue.
        await db.update(T.orders).set({ status: "rejected" }).where(eq(T.orders.id, order.id));
        return NextResponse.json({ error: pay.message }, { status: 402 });
      }
      return NextResponse.json({ order: { id: order.id, status: order.status, totalCents: total, delivery: dj, accessKey: order.idempotencyKey } });
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      return NextResponse.json({ error: m && !/sqlite|unique constraint|sql/i.test(m) ? m : "Order failed" }, { status: 400 });
    }
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
