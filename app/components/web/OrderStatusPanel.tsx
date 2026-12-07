"use client";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import { IconCheck } from "@/components/shared/icons";
import type { WebOrder } from "@/lib/client/types";

/* Honest status copy for a website order. The words only claim what has
   actually happened: an unpaid order has NOT gone to the kitchen, a paid
   order in manual review mode is "waiting for the restaurant" (not yet
   "confirmed"), and "the kitchen has it" appears only once the order is
   really in the kitchen. */
function copyFor(o: WebOrder, restaurantAddress: string): { title: string; body: string } {
  const delivery = o.kind === "web-delivery";
  switch (o.status) {
    case "awaiting_payment":
      return {
        title: "Payment needed",
        body: "Your order is saved, but it has not gone to the kitchen — nothing is being made yet. Pay below and it goes straight through.",
      };
    case "pending":
      return {
        title: "Paid — waiting for the restaurant",
        body: "Your payment went through. The restaurant reviews each order before making it, so your food goes to the kitchen as soon as they confirm.",
      };
    case "in_kitchen":
      return {
        title: "Confirmed — the kitchen has it",
        body: delivery
          ? "Your food is being made. A courier is arranged once it is ready."
          : "Your food is being made. We will update this page when it is ready to pick up.",
      };
    case "served":
      return delivery
        ? { title: "Your order is ready", body: "Your food has left the kitchen — courier updates appear below as they come in." }
        : { title: "Ready for pickup", body: `Come to ${restaurantAddress} and give your name — your order is at the counter.` };
    case "completed":
      return { title: "All done — thank you!", body: "This order is complete. Hope you enjoyed it." };
    case "rejected":
      return {
        title: "The restaurant couldn't take this order",
        body: "Sorry about that. If a payment went through, it is refunded automatically.",
      };
    case "cancelled":
      return { title: "This order was cancelled", body: "If a payment went through, it is refunded automatically." };
    default:
      return { title: `Order ${o.status}`, body: "This page updates on its own as things change." };
  }
}

export function OrderStatusPanel({ order, brand, restaurantAddress, paying, payError, onPay, onNewOrder }: {
  order: WebOrder;
  brand: string;
  restaurantAddress: string;
  paying: boolean;
  payError: string;
  /** cardToken "ok" pays; "decline" is the demo's simulated decline. */
  onPay: (cardToken: string) => void;
  onNewOrder: () => void;
}) {
  const awaiting = order.status === "awaiting_payment";
  const copy = copyFor(order, restaurantAddress);
  const d = order.delivery;
  return (
    <section className={`${cardCls} mx-4 mt-6 p-6 animate-rise`} aria-label="Order status">
      <div className="text-center">
        <div className={`mx-auto w-14 h-14 rounded-full flex items-center justify-center mb-3 ${awaiting ? "bg-amber-100 text-amber-700" : "bg-emerald-100 text-emerald-700"}`}>
          <IconCheck className="w-7 h-7" />
        </div>
        <h2 className="font-display text-xl mb-1">Order #{order.id} — {copy.title}</h2>
        <p className="text-sm text-stone-600 leading-relaxed max-w-md mx-auto">{copy.body}</p>
      </div>

      <div className="mt-5 border-t border-stone-100 pt-4 grid gap-1 text-[15px]">
        {order.items.map((i) => (
          <div key={i.id} className="flex justify-between gap-3 py-0.5">
            <span className="min-w-0 truncate">{i.qty}× {i.nameSnapshot}</span>
            <span className="tabular-nums text-stone-600">{money(i.priceSnapshotCents * i.qty)}</span>
          </div>
        ))}
        {order.deliveryFeeCents > 0 && (
          <div className="flex justify-between gap-3 py-0.5 text-stone-600">
            <span>Delivery</span><span className="tabular-nums">{money(order.deliveryFeeCents)}</span>
          </div>
        )}
        <div className="flex justify-between gap-3 border-t border-stone-100 mt-1.5 pt-2 font-semibold">
          <span>{awaiting ? "Total to pay" : "Total"}</span>
          <span className="tabular-nums">{money(order.totalCents)}</span>
        </div>
      </div>

      {(d?.courierStatus || d?.etaMin || d?.trackingToken) && !awaiting && (
        <p className="text-sm text-stone-600 mt-4 bg-[#f3efe9] rounded-xl px-3.5 py-2.5">
          {d.courierStatus && <>Courier: <span className="font-medium">{d.courierStatus}</span></>}
          {d.etaMin ? <> · about {d.etaMin} min</> : null}
          {d.trackingToken ? <> · tracking {d.trackingToken}</> : null}
        </p>
      )}

      {awaiting && (
        <div className="mt-5">
          {payError && <p className="text-sm bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 mb-3">{payError}</p>}
          <button onClick={() => onPay("ok")} disabled={paying}
            className="btn-brand w-full min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50" style={{ background: brand }}>
            {paying ? "Paying…" : `Pay ${money(order.totalCents)}`}
          </button>
          <p className="text-xs text-stone-500 mt-2.5 text-center">
            Payment is simulated in this phase.{" "}
            <button type="button" onClick={() => onPay("decline")} disabled={paying} className="inline-flex items-center min-h-11 px-1 underline underline-offset-2">Simulate a declined card</button>
          </p>
        </div>
      )}

      <div className="text-center mt-5">
        <button type="button" onClick={onNewOrder} className="inline-flex items-center min-h-11 px-2 text-sm font-medium text-stone-600 underline underline-offset-4">
          Start a new order
        </button>
        {awaiting && <p className="text-xs text-stone-500 mt-1.5">If you leave it, this order is simply never made — you won&rsquo;t be charged.</p>}
      </div>
    </section>
  );
}
