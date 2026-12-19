"use client";
import { Check, Receipt } from "lucide-react";
import { money } from "@/components/shared/format";
import { btnOutline, cardCls } from "@/components/shared/primitives";
import type { GuestState } from "@/lib/client/types";

const ORDER_STEPS = ["Placed", "Confirmed", "In the kitchen", "Served"];

export function OrderTracker({ orders, photoById, brand, onCall, onReorder, canOrder }: {
  orders: NonNullable<GuestState["tableOrders"]>; photoById: Map<number, string>; brand: string;
  onCall: (reason: string) => void;
  onReorder?: (order: NonNullable<GuestState["tableOrders"]>[number]) => void;
  canOrder?: boolean;
}) {
  return (
    <section className="px-4 lg:px-6 mt-5 grid gap-4 lg:grid-cols-2 lg:items-start">
      {orders.length === 0 && (
        <div className={`${cardCls} p-6 text-center`}>
          <div className="mx-auto w-12 h-12 rounded-full bg-[#f3efe9] text-stone-400 flex items-center justify-center mb-3"><Receipt className="w-6 h-6" /></div>
          <p className="font-medium">No orders yet</p>
          <p className="text-sm text-stone-500 mt-1">When anyone at this table orders, it will show up here with live status.</p>
        </div>
      )}
      {orders.map((o) => {
        const current = o.status === "pending" ? 0 : o.status === "in_kitchen" ? 2 : 3;
        const total = o.items.reduce((a, i) => a + i.priceSnapshotCents * i.qty, 0);
        return (
          <div key={o.id} className={`${cardCls} p-4`}>
            <div className="flex items-baseline justify-between gap-2">
              <span className="font-semibold">{o.guestName}</span>
              <span className="text-xs text-stone-400">{new Date(o.createdAt).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}</span>
            </div>
            <div className="flex items-start mt-4 mb-1" aria-label={`Status: ${ORDER_STEPS[current]}`}>
              {ORDER_STEPS.map((s, idx) => {
                const done = idx < current || o.status === "served" || o.status === "completed";
                const isCurrent = idx === current && !done;
                return (
                  <div key={s} className={`flex items-start ${idx < ORDER_STEPS.length - 1 ? "flex-1" : ""}`}>
                    <div className="flex flex-col items-center w-8 shrink-0">
                      <span className={`w-6 h-6 rounded-full flex items-center justify-center border-2 ${done ? "text-white border-transparent" : isCurrent ? "bg-white" : "bg-white border-stone-200 text-transparent"}`}
                        style={done ? { background: brand } : isCurrent ? { borderColor: brand } : undefined}>
                        {done ? <Check className="w-3.5 h-3.5" /> : isCurrent ? <span className="w-2 h-2 rounded-full" style={{ background: brand }} /> : null}
                      </span>
                      <span className={`text-[10px] leading-tight text-center mt-1 ${done || isCurrent ? "font-semibold text-stone-800" : "text-stone-400"}`}>{s}</span>
                    </div>
                    {idx < ORDER_STEPS.length - 1 && <span className={`flex-1 h-0.5 mt-3 rounded ${idx < current || o.status === "served" || o.status === "completed" ? "" : "bg-stone-200"}`} style={idx < current || o.status === "served" || o.status === "completed" ? { background: brand } : undefined} />}
                  </div>
                );
              })}
            </div>
            <ul className="mt-3 grid gap-2.5">
              {o.items.map((i) => {
                const photo = i.menuItemId ? photoById.get(i.menuItemId) : undefined;
                return (
                  <li key={i.id} className="flex items-center gap-3">
                    {photo
                      ? <img src={photo} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                      : <span className="w-11 h-11 rounded-lg bg-[#f3efe9] text-stone-300 flex items-center justify-center shrink-0"><Receipt className="w-5 h-5" /></span>}
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium leading-snug">{i.qty} × {i.nameSnapshot}</span>
                      {i.modifiers.length > 0 && <span className="block text-xs text-stone-400 truncate">{i.modifiers.map((m) => m.name).join(", ")}</span>}
                    </span>
                    <span className="text-sm tabular-nums text-stone-600">{money(i.priceSnapshotCents * i.qty)}</span>
                  </li>
                );
              })}
            </ul>
            <div className="flex justify-between items-center border-t border-stone-100 mt-3 pt-2.5 text-sm">
              <span className="text-stone-500">Order total</span><span className="font-semibold tabular-nums">{money(total)}</span>
            </div>
            {canOrder && onReorder && (
              <button onClick={() => onReorder(o)} className="btn-brand w-full min-h-11 mt-3 rounded-xl text-white text-sm font-semibold transition duration-150 active:scale-[0.98]" style={{ background: brand }}>
                Order this again
              </button>
            )}
          </div>
        );
      })}
      <div>
        <p className="text-sm font-medium text-stone-700 mb-2">Need something?</p>
        <div className="flex flex-wrap gap-2">
          {["Water", "Bill", "Help", "Other"].map((reason) => (
            <button key={reason} onClick={() => onCall(reason)} className={`${btnOutline} flex-1 !min-h-11 px-2 whitespace-nowrap`}>Call: {reason}</button>
          ))}
        </div>
      </div>
    </section>
  );
}
