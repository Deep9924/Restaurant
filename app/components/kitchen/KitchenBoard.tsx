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
      <header className="sticky top-0 z-30 bg-[#171210]/95 backdrop-blur px-4 py-3 flex items-center gap-2 border-b border-white/10">
        <h1 className="font-display text-[22px]">Kitchen</h1>
        <div className="flex gap-1.5 ml-3 overflow-x-auto no-scrollbar">
          <button onClick={() => onStation("")} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap transition duration-150 active:scale-[0.97] ${station === "" ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>All stations</button>
          {state.stations.map((s) => (
            <button key={s.id} onClick={() => onStation(String(s.id))} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap transition duration-150 active:scale-[0.97] ${station === String(s.id) ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>{s.name}</button>
          ))}
        </div>
        <span className="ml-auto text-sm text-stone-400 shrink-0">{staffName}</span>
      </header>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 p-4 items-start">
        {state.kds.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 flex flex-col items-center justify-center text-center py-24">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 text-emerald-400 flex items-center justify-center mb-4"><IconCheck className="w-8 h-8" /></div>
            <p className="font-display text-2xl">All clear</p>
            <p className="text-stone-400 mt-1.5">Nothing on the board. Orders on their way to the kitchen will appear here.</p>
          </div>
        )}
        {state.kds.map((o) => (
          <KdsOrderCard key={o.orderId} order={o} onBump={onBump} onBumpAll={onBumpAll} onVoid={onVoid} />
        ))}
      </div>
    </>
  );
}
