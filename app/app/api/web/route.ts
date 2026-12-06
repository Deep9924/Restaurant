import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { ensureSeeded, getDb, tables as T } from "@/lib/db";
import { J, defaultDelivery, simulatedQuotes, pickQuote, simulatedDistanceKm, type DeliverySettings } from "@/lib/core";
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
    const db = getDb();
    const o = (await db.select().from(T.orders).where(eq(T.orders.id, Number(orderId))).limit(1))[0];
    if (!o) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    const items = await db.select().from(T.orderItems).where(eq(T.orderItems.orderId, o.id));
    return NextResponse.json({ order: { ...o, delivery: J(o.deliveryJson, {}), items } });
  }
  return NextResponse.json({
    restaurant: { name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor, coverUrl: r.coverUrl },
    menu: await menuFull(r.id),
    delivery: settings(r),
  });
}

export async function POST(req: NextRequest) {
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
      const order = await insertOrder({
        restaurant: r, sessionId: null, kind, guestName: String(body.guestName ?? "Website guest").slice(0, 40),
        idempotencyKey: String(body.idempotencyKey ?? `web-${Date.now()}`), lines: body.items ?? [],
        tableLabel: kind === "web-delivery" ? "Delivery" : "Pickup",
        deliveryFeeCents: fee, deliveryProvider: provider, deliveryJson: JSON.stringify(dj),
      });
      // Simulated card payment for the website order (food + delivery fee).
      const pay = await createPayment({ amountCents: order.subtotalCents + order.taxCents + fee, method: "card", cardToken: body.cardToken });
      const db = getDb();
      await db.insert(T.payments).values({
        restaurantId: r.id, sessionId: null, orderId: order.id, provider: "sim-card",
        amountCents: order.subtotalCents + order.taxCents + fee, tipCents: 0, status: pay.status,
        idempotencyKey: `webpay-${order.idempotencyKey}`, createdAt: Date.now(),
      });
      if (pay.status !== "succeeded") return NextResponse.json({ error: pay.message }, { status: 402 });
      return NextResponse.json({ order: { id: order.id, status: order.status, totalCents: order.subtotalCents + order.taxCents + fee, delivery: dj } });
    } catch (e) {
      return NextResponse.json({ error: e instanceof Error ? e.message : "Order failed" }, { status: 400 });
    }
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
