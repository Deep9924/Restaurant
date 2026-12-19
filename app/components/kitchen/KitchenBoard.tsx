"use client";
import { IconCheck } from "@/components/shared/icons";
import { KdsOrderCard } from "@/components/kitchen/KdsOrderCard";
import type { KdsOrder, StaffState } from "@/lib/client/types";

export function KitchenBoard({ state, station, staffName, onStation, onBump, onBumpAll, onVoid }: {
  state: StaffState; station: string; staffName: string;
  onStation: (s: string) => void; onBump: (itemId: number) => void; onBumpAll: (order: KdsOrder) => void;
  onVoid?: (order: KdsOrder) => void;
}) {
  return (
    <>
      <header className="sticky top-0 z-30 bg-[#171210]/95 backdrop-blur px-4 py-3 border-b border-white/10">
        {/* Two rows at every width: title + signed-in name, then the
            station tabs in their OWN scrollable row. The old single row
            put the tab strip in a flex cell without min-w-0, so its
            overflow-x-auto never engaged and the whole board rendered
            wider than a phone viewport (fixed 2026-12-06). */}
        <div className="flex items-center gap-3 min-w-0">
          <h1 className="font-display text-xl shrink-0">Kitchen</h1>
          <span className="ml-auto text-[13px] text-stone-400 truncate min-w-0">{staffName}</span>
        </div>
        <div className="flex gap-1.5 mt-2.5 overflow-x-auto no-scrollbar max-w-full" aria-label="Stations">
          <button onClick={() => onStation("")} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition duration-150 active:scale-[0.97] ${station === "" ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>All stations</button>
          {state.stations.map((s) => (
            <button key={s.id} onClick={() => onStation(String(s.id))} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap shrink-0 transition duration-150 active:scale-[0.97] ${station === String(s.id) ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>{s.name}</button>
          ))}
        </div>
      </header>
      <div className="grid md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 p-4 lg:p-5 items-start min-w-0">
        {state.kds.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 flex flex-col items-center justify-center text-center py-24">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 text-emerald-400 flex items-center justify-center mb-4"><IconCheck className="w-8 h-8" /></div>
            <p className="font-display text-xl">All clear</p>
            <p className="text-sm text-stone-400 mt-1.5">Nothing on the board. Orders on their way to the kitchen will appear here.</p>
          </div>
        )}
        {state.kds.map((o) => (
          <KdsOrderCard key={o.orderId} order={o} onBump={onBump} onBumpAll={onBumpAll} onVoid={onVoid} />
        ))}
      </div>
    </>
  );
}
