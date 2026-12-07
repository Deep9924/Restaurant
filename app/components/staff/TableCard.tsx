"use client";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import type { FloorEntry } from "@/lib/client/types";

export const STATUS_TEXT: Record<string, string> = {
  empty: "Empty", ordering: "Ordering", waiting_approval: "Order waiting", open_balance: "Bill open", help: "Calling staff", paid: "Paid",
};
export const STATUS_DOT: Record<string, string> = {
  empty: "bg-stone-300", ordering: "bg-emerald-500", waiting_approval: "bg-amber-500", open_balance: "bg-stone-900", help: "bg-red-500", paid: "bg-emerald-500",
};

export function TableCard({ entry: f, selected, inCombine, combineMode, onSelect, onToggleCombine }: {
  entry: FloorEntry; selected: boolean; inCombine: boolean; combineMode: boolean;
  onSelect: (f: FloorEntry) => void; onToggleCombine: (tableId: number, on: boolean) => void;
}) {
  const statusKey = f.needsClearing ? "" : f.status;
  return (
    <div
      className={`${cardCls} p-3 text-left flex flex-col min-h-[112px] transition duration-150 ${selected ? "!border-stone-900 ring-1 ring-stone-900" : ""} ${f.members.length > 1 ? "ring-1 ring-stone-300" : ""} ${inCombine ? "bg-[#f3efe9]" : ""}`}>
      <button onClick={() => onSelect(f)} className="w-full text-left flex-1">
        <div className="flex justify-between items-baseline gap-2">
          <span className="font-display text-[17px] leading-none">{f.label}</span>
          <span className="text-xs text-stone-400 tabular-nums">{f.members.reduce((a, m) => a + m.seats, 0)} seats</span>
        </div>
        <div className="flex items-center gap-1.5 text-[13px] mt-2">
          <span className={`w-2 h-2 rounded-full shrink-0 ${f.needsClearing ? "bg-stone-400" : STATUS_DOT[statusKey] ?? "bg-stone-300"}`} />
          <span className="text-stone-600">{f.needsClearing ? "Needs clearing" : STATUS_TEXT[f.status] ?? f.status}</span>
        </div>
        {f.dueCents > 0 && <div className="text-[13px] mt-1 tabular-nums">Bill open · <span className="font-semibold">{money(f.dueCents)}</span></div>}
        {f.pendingCount > 0 && <div className="text-[13px] text-amber-700 font-medium mt-1">{f.pendingCount} order{f.pendingCount > 1 ? "s" : ""} waiting</div>}
        {f.openCallCount > 0 && <div className="text-[13px] text-red-700 font-medium mt-1">Calling staff</div>}
      </button>
      {combineMode && (
        <label className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-stone-100 text-xs text-stone-500 cursor-pointer min-h-8">
          <input type="checkbox" aria-label="Select this table to combine" className="w-5 h-5 accent-stone-900" checked={inCombine} onChange={(e) => onToggleCombine(f.primaryTableId, e.target.checked)} />
          Combine this table
        </label>
      )}
    </div>
  );
}
