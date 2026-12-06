"use client";
import { Minus, Plus } from "lucide-react";

/* The one quantity control used everywhere a quantity can change:
   cart lines (guest + web), dish cards. Minus at 1 removes the line —
   callers pass onQty(0) handling. `dark` renders on the stone-900
   cart surfaces; default renders on white. */
export function QtyStepper({ qty, onQty, dark = false, small = false }: {
  qty: number; onQty: (q: number) => void; dark?: boolean; small?: boolean;
}) {
  const btn = small ? "w-9 h-9" : "w-11 h-11";
  return (
    <span className={`inline-flex items-center rounded-xl border overflow-hidden shrink-0 ${dark ? "border-white/25" : "border-stone-300 bg-white"}`}>
      <button type="button" aria-label="One less"
        className={`${btn} flex items-center justify-center transition duration-150 ${dark ? "text-white active:bg-white/15" : "text-stone-600 active:bg-stone-100"}`}
        onClick={(e) => { e.stopPropagation(); onQty(Math.max(0, qty - 1)); }}>
        <Minus className="w-4 h-4" />
      </button>
      <span className={`w-7 text-center font-semibold tabular-nums text-[15px] ${dark ? "text-white" : ""}`}>{qty}</span>
      <button type="button" aria-label="One more"
        className={`${btn} flex items-center justify-center transition duration-150 ${dark ? "text-white active:bg-white/15" : "text-stone-600 active:bg-stone-100"}`}
        onClick={(e) => { e.stopPropagation(); onQty(qty + 1); }}>
        <Plus className="w-4 h-4" />
      </button>
    </span>
  );
}
