"use client";
import { useCallback, useEffect, useState } from "react";
import { usePoll, PinLogin, OfflineBanner, staffPost, elapsed, timerClass } from "@/app/_ui";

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
  if (!state) return <main className="p-6 text-stone-500">Loading…</main>;

  const bump = async (itemId: number) => { await staffPost({ action: "bumpItem", itemId }, "Bump item"); load(); };

  return (
    <main className="min-h-screen bg-stone-950 text-stone-50">
      <OfflineBanner />
      <header className="px-4 py-3 flex items-center gap-2 border-b border-stone-800">
        <h1 className="font-display text-xl">Kitchen</h1>
        <div className="flex gap-1.5 ml-3">
          <button onClick={() => setStation("")} className={`px-3 py-1.5 rounded-lg text-sm ${station === "" ? "bg-white text-stone-900" : "bg-stone-800"}`}>All stations</button>
          {state.stations.map((s) => (
            <button key={s.id} onClick={() => setStation(String(s.id))} className={`px-3 py-1.5 rounded-lg text-sm ${station === String(s.id) ? "bg-white text-stone-900" : "bg-stone-800"}`}>{s.name}</button>
          ))}
        </div>
        <span className="ml-auto text-sm text-stone-400">{staff.name}</span>
      </header>
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-3 p-4 items-start">
        {state.kds.length === 0 && <p className="text-stone-400">Nothing on the board. Approved orders will appear here.</p>}
        {state.kds.map((o) => (
          <article key={o.orderId} className="bg-stone-900 border border-stone-800 rounded-xl p-4">
            <div className="flex items-baseline gap-2">
              <span className="font-display text-2xl">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : o.kind === "web-pickup" ? "Pickup" : "Counter")}</span>
              <span className="text-stone-400 text-sm">{o.guestName}</span>
              <span className={`ml-auto text-xs px-2 py-1 rounded-full font-medium ${timerClass(o.approvedAt ?? o.createdAt)}`}>{elapsed(o.approvedAt ?? o.createdAt)}</span>
            </div>
            <ul className="mt-3 grid gap-2">
              {o.items.map((i) => (
                <li key={i.id} className={`flex gap-2 items-start rounded-lg px-3 py-2 ${i.status === "done" ? "bg-stone-800/50 text-stone-500" : "bg-stone-800"}`}>
                  <span className="font-semibold text-lg leading-none mt-0.5">{i.qty}×</span>
                  <span className="flex-1">
                    <span className={i.status === "done" ? "line-through" : ""}>{i.nameSnapshot}</span>
                    {i.modifiers.length > 0 && <span className="block text-sm text-stone-400">{i.modifiers.map((m) => m.name).join(", ")}</span>}
                    {i.instructions && <span className="block text-sm text-amber-300">“{i.instructions}”</span>}
                    {i.allergenNote && <span className="block text-sm text-red-400 font-medium">Allergy: {i.allergenNote}</span>}
                    {i.movedFlag && <span className="block text-sm text-sky-300">{i.movedFlag}</span>}
                  </span>
                  {i.status === "queued" && <button onClick={() => bump(i.id)} className="px-3 py-1.5 bg-emerald-600 text-white rounded-md text-sm font-medium shrink-0">Done</button>}
                  {i.status === "done" && <span className="text-xs text-stone-500 shrink-0 mt-1">done</span>}
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </main>
  );
}
