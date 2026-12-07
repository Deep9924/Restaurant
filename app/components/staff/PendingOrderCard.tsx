"use client";
import { elapsed, money } from "@/components/shared/format";
import { btnSm, btnSmGhost, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { IconAlert } from "@/components/shared/icons";
import { notifySuccess } from "@/components/shared/notify";
import type { PendingOrder, StaffState } from "@/lib/client/types";
import type { StaffActFn } from "@/components/staff/types";

export function PendingOrders({ orders, act, onBlock }: {
  orders: StaffState["pendingOrders"]; act: StaffActFn;
  onBlock: (t: { sessionId: number; deviceId: string }) => void;
}) {
  if (orders.length === 0) return null;
  return (
    <section className={`mb-4 ${cardCls} p-4`}>
      <h2 className={`${sectionTitleCls} mb-3`}>Orders waiting for approval</h2>
      <div className="grid gap-2.5">
        {orders.map((o) => (
          <PendingOrderCard key={o.id} order={o} act={act} onBlock={onBlock} />
        ))}
      </div>
    </section>
  );
}

function PendingOrderCard({ order: o, act, onBlock }: {
  order: PendingOrder; act: StaffActFn;
  onBlock: (t: { sessionId: number; deviceId: string }) => void;
}) {
  return (
    <div className={`border rounded-xl px-4 py-3 text-sm ${o.flags.length ? "border-amber-300 bg-amber-50/60" : "border-stone-200 bg-white"}`}>
      <div className="flex gap-2 items-baseline">
        <span className="font-display text-[15px] leading-none">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : "Pickup")}</span>
        <span className="font-medium">{o.guestName}</span><span className="text-stone-400 tabular-nums">{elapsed(o.createdAt)} ago</span>
        <span className="ml-auto font-semibold tabular-nums">{money(o.subtotalCents + o.taxCents)}</span>
      </div>
      <ul className="text-stone-600 mt-2 grid gap-0.5">
        {o.items.map((i) => (
          <li key={i.id}>{i.qty} × {i.nameSnapshot}{i.modifiers.length ? ` (${i.modifiers.map((m) => m.name).join(", ")})` : ""}
            {i.instructions && <span className="text-stone-500"> — “{i.instructions}”</span>}
            {i.allergenNote && <span className="text-red-700 font-semibold"> — Allergy: {i.allergenNote}</span>}
          </li>
        ))}
      </ul>
      {o.courier?.label && (
        <p className="text-stone-500 mt-2">Courier: <span className="font-medium text-stone-700">{o.courier.label}</span>{o.courier.status ? ` · ${o.courier.status}` : ""}{o.courier.trackingToken ? ` · tracking ${o.courier.trackingToken}` : ""}</p>
      )}
      {o.flags.length > 0 && (
        <div className="flex flex-wrap gap-1.5 mt-2.5">
          {o.flags.map((f) => <span key={f} className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-100 border border-amber-200 rounded-full px-2.5 py-1"><IconAlert className="w-3.5 h-3.5" />{f}</span>)}
        </div>
      )}
      <div className="flex flex-wrap gap-2 mt-3">
        <button onClick={async () => { const { ok, queued } = await act({ action: "approveOrder", orderId: o.id }, "Approve order"); if (ok && !queued) notifySuccess("Order approved — sent to the kitchen.", "order-approved"); }} className={`${btnSm} bg-emerald-700 text-white hover:bg-emerald-800 active:bg-emerald-900 px-4`}>Approve</button>
        <button onClick={() => act({ action: "rejectOrder", orderId: o.id }, "Reject order")} className={btnSmOutline}>Reject</button>
        {o.deviceId && o.sessionId && <button onClick={() => onBlock({ sessionId: o.sessionId!, deviceId: o.deviceId! })} className={btnSmGhost}>Block this phone</button>}
      </div>
    </div>
  );
}
