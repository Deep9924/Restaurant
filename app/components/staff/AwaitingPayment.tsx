"use client";
import { money } from "@/components/shared/format";
import type { StaffState } from "@/lib/client/types";

/* Website orders that were started but never paid. Shown so staff can see
   abandoned checkouts — clearly marked unpaid. These are not kitchen
   tickets and there is deliberately nothing to approve or act on here:
   an order only leaves this state when its payment succeeds. */
export function AwaitingPayment({ orders }: { orders: StaffState["awaitingPayment"] }) {
  if (!orders || orders.length === 0) return null;
  return (
    <section className="mb-4 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3" aria-label="Website orders awaiting payment">
      <h2 className="text-sm font-semibold text-amber-900">
        Website orders awaiting payment — not sent to the kitchen
      </h2>
      <p className="text-[13px] text-amber-800 mt-0.5">
        These checkouts were never paid, so nothing here will be made. An order leaves this list on its own when the guest pays.
      </p>
      <div className="grid gap-1.5 mt-2.5">
        {orders.map((o) => (
          <div key={o.id} className="flex items-baseline gap-2.5 text-sm bg-white/70 rounded-lg px-3 py-2">
            <span className="font-semibold">#{o.id}</span>
            <span className="font-medium">{o.kind === "web-delivery" ? "Delivery" : "Pickup"}</span>
            <span className="text-stone-600 truncate flex-1 min-w-0">
              {o.guestName} · {o.items.map((i) => `${i.qty}× ${i.nameSnapshot}`).join(", ")}
            </span>
            <span className="tabular-nums font-semibold">{money(o.totalCents)}</span>
            <span className="text-[11px] font-bold uppercase tracking-wide text-amber-700 bg-amber-100 border border-amber-300 rounded px-1.5 py-0.5">Unpaid</span>
          </div>
        ))}
      </div>
    </section>
  );
}
