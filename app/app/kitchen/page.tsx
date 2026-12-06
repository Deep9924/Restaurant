"use client";
import { useCallback, useEffect, useState } from "react";
import { usePoll, PinLogin, OfflineBanner, staffPost, elapsed, timerClass, IconClock, IconCheck, IconAlert, SkeletonRows } from "@/app/_ui";

interface KdsItem { id: number; nameSnapshot: string; qty: number; status: string; instructions: string; allergenNote: string; movedFlag: string | null; modifiers: { name: string }[] }
interface KdsOrder { orderId: number; kind: string; tableLabel: string; guestName: string; status: string; createdAt: number; approvedAt: number | null; items: KdsItem[] }
interface KState { staff: { name: string; role: string }; kds: KdsOrder[]; stations: { id: number; name: string }[] }

export default function KitchenPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<KState | null>(null);
  const [station, setStation] = useState<string>("");
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    const res = await fetch(`/api/staff${station ? `?station=${station}` : ""}`);
    if (res.status === 401) { setStaff(null); return; }
    const data = await res.json().catch(() => null);
    if (data) { setState(data); setStaff(data.staff); }
  }, [station]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 4000);
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 1000); return () => clearInterval(id); }, []);

  if (!staff) return <PinLogin title="Kitchen display" onDone={(s) => { setStaff(s); load(); }} />;
  if (!state) return <main className="min-h-screen bg-[#171210] p-4" aria-label="Loading"><SkeletonRows rows={3} dark /></main>;

  const bump = async (itemId: number) => { await staffPost({ action: "bumpItem", itemId }, "Bump item"); load(); };

  return (
    <main className="min-h-screen bg-[#171210] text-stone-50">
      <OfflineBanner />
      <header className="sticky top-0 z-30 bg-[#171210]/95 backdrop-blur px-4 py-3 flex items-center gap-2 border-b border-white/10">
        <h1 className="font-display text-[22px]">Kitchen</h1>
        <div className="flex gap-1.5 ml-3 overflow-x-auto no-scrollbar">
          <button onClick={() => setStation("")} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap transition duration-150 active:scale-[0.97] ${station === "" ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>All stations</button>
          {state.stations.map((s) => (
            <button key={s.id} onClick={() => setStation(String(s.id))} className={`min-h-11 px-4 rounded-xl text-sm font-medium whitespace-nowrap transition duration-150 active:scale-[0.97] ${station === String(s.id) ? "bg-white text-stone-900" : "bg-white/10 text-stone-200"}`}>{s.name}</button>
          ))}
        </div>
        <span className="ml-auto text-sm text-stone-400 shrink-0">{staff.name}</span>
      </header>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4 p-4 items-start">
        {state.kds.length === 0 && (
          <div className="md:col-span-2 xl:col-span-3 flex flex-col items-center justify-center text-center py-24">
            <div className="w-16 h-16 rounded-full bg-white/5 border border-white/10 text-emerald-400 flex items-center justify-center mb-4"><IconCheck className="w-8 h-8" /></div>
            <p className="font-display text-2xl">All clear</p>
            <p className="text-stone-400 mt-1.5">Nothing on the board. Approved orders will appear here.</p>
          </div>
        )}
        {state.kds.map((o) => (
          <article key={o.orderId} className="bg-[#221a15] border border-white/10 rounded-2xl p-4 shadow-[0_2px_8px_rgba(0,0,0,0.35)]">
            <div className="flex items-center gap-2.5">
              <span className="font-display text-[28px] leading-none">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : o.kind === "web-pickup" ? "Pickup" : "Counter")}</span>
              <span className="text-stone-400 text-sm truncate">{o.guestName}</span>
              <span className={`ml-auto inline-flex items-center gap-1.5 text-sm px-2.5 py-1 rounded-full font-semibold tabular-nums shrink-0 ${timerClass(o.approvedAt ?? o.createdAt)}`}>
                <IconClock className="w-4 h-4" />{elapsed(o.approvedAt ?? o.createdAt)}
              </span>
            </div>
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
                  {i.status === "queued" && <button onClick={() => bump(i.id)} className="min-h-11 px-4 bg-emerald-600 text-white rounded-xl text-sm font-semibold shrink-0 transition duration-150 hover:bg-emerald-500 active:bg-emerald-700 active:scale-[0.97]">Done</button>}
                  {i.status === "done" && <span className="inline-flex items-center gap-1 text-xs text-stone-500 shrink-0 mt-1.5"><IconCheck className="w-3.5 h-3.5" />done</span>}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </main>
  );
}
