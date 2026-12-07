"use client";
import { elapsed, timerClass } from "@/components/shared/format";
import { IconAlert, IconCheck, IconClock } from "@/components/shared/icons";
import type { KdsOrder } from "@/lib/client/types";

export function KdsOrderCard({ order: o, onBump, onBumpAll, onVoid }: { order: KdsOrder; onBump: (itemId: number) => void; onBumpAll: (order: KdsOrder) => void; onVoid?: (order: KdsOrder) => void }) {
  const queuedCount = o.items.filter((i) => i.status === "queued").length;
  return (
    <article className="bg-[#221a15] border border-white/10 rounded-2xl p-4 shadow-[0_2px_8px_rgba(0,0,0,0.35)] min-w-0 w-full">
      {/* Header wraps: title + guest ellipsize inside their cells, and
          the timer / All done / Void move to a second line on narrow
          cards instead of squeezing the row past the card edge. */}
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-2 min-w-0">
        <span className="font-display text-2xl leading-none min-w-0 truncate">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : o.kind === "web-pickup" ? "Pickup" : "Counter")}</span>
        <span className="text-stone-400 text-[13px] truncate min-w-0">{o.guestName}</span>
        <span className={`ml-auto inline-flex items-center gap-1.5 text-[13px] px-2 py-1 rounded-full font-semibold tabular-nums shrink-0 ${timerClass(o.approvedAt ?? o.createdAt)}`}>
          <IconClock className="w-4 h-4" />{elapsed(o.approvedAt ?? o.createdAt)}
        </span>
        {queuedCount > 1 && (
          <button onClick={() => onBumpAll(o)} className="min-h-11 px-4 bg-emerald-600 text-white rounded-xl text-sm font-semibold shrink-0 transition duration-150 hover:bg-emerald-500 active:bg-emerald-700 active:scale-[0.97]">All done</button>
        )}
        {onVoid && o.status === "in_kitchen" && (
          <button onClick={() => onVoid(o)} className="min-h-11 px-4 border border-red-400/50 text-red-300 rounded-xl text-sm font-semibold shrink-0 transition duration-150 hover:bg-red-500/10 active:scale-[0.97]">Void</button>
        )}
      </div>
      {o.courier?.label && (
        <p className="text-[13px] text-stone-400 mt-2">Courier: <span className="text-stone-200 font-medium">{o.courier.label}</span>{o.courier.status ? ` · ${o.courier.status}` : ""}{o.courier.trackingToken ? ` · tracking ${o.courier.trackingToken}` : ""}</p>
      )}
      <ul className="mt-3.5 grid gap-2">
        {o.items.map((i) => (
          <li key={i.id} className={`flex gap-3 items-start rounded-xl px-3.5 py-3 transition duration-150 ${i.status === "done" ? "bg-white/[0.03] text-stone-500" : "bg-white/[0.06]"}`}>
            <span className="font-bold text-xl leading-none mt-0.5 w-9 shrink-0 tabular-nums">{i.qty}×</span>
            <span className="flex-1 min-w-0">
              <span className={`text-[17px] font-medium leading-snug ${i.status === "done" ? "line-through" : ""}`}>{i.nameSnapshot}</span>
              {i.modifiers.length > 0 && <span className="block text-sm text-stone-400 mt-0.5">{i.modifiers.map((m) => m.name).join(", ")}</span>}
              {i.instructions && <span className="block text-sm text-amber-300 mt-0.5">“{i.instructions}”</span>}
              {i.allergenNote && <span className="flex items-center gap-1.5 text-sm text-red-300 font-semibold mt-0.5"><IconAlert className="w-4 h-4" />Allergy: {i.allergenNote}</span>}
              {i.movedFlag && <span className="block text-sm text-sky-300 mt-0.5">{i.movedFlag}</span>}
            </span>
            {i.status === "queued" && <button onClick={() => onBump(i.id)} className="min-h-11 px-4 bg-emerald-600 text-white rounded-xl text-sm font-semibold shrink-0 transition duration-150 hover:bg-emerald-500 active:bg-emerald-700 active:scale-[0.97]">Done</button>}
            {i.status === "done" && <span className="inline-flex items-center gap-1 text-xs text-stone-500 shrink-0 mt-1.5"><IconCheck className="w-3.5 h-3.5" />done</span>}
          </li>
        ))}
      </ul>
    </article>
  );
}
