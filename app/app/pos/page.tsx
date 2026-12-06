"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { money, usePoll, PinLogin, OfflineBanner, staffPost } from "@/app/_ui";

interface Item { id: number; name: string; priceCents: number; photoUrl: string; is86ed: number }
interface Cat { id: number; name: string; items: Item[] }
interface FloorEntry { primaryTableId: number; label: string; sessionId: number | null }
interface SState { staff: { name: string; role: string }; menu: Cat[]; floor: FloorEntry[] }

export default function PosPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<SState | null>(null);
  const [cart, setCart] = useState<{ itemId: number; qty: number }[]>([]);
  const [tableId, setTableId] = useState("");
  const [lastOrder, setLastOrder] = useState<{ id: number; totalCents: number } | null>(null);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/staff");
    if (res.status === 401) { setStaff(null); return; }
    const data = await res.json().catch(() => null);
    if (data) { setState(data); setStaff(data.staff); }
  }, []);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 8000);

  const flat = useMemo(() => (state?.menu ?? []).flatMap((c) => c.items), [state]);
  const total = cart.reduce((a, l) => a + (flat.find((i) => i.id === l.itemId)?.priceCents ?? 0) * l.qty, 0);

  if (!staff) return <PinLogin title="POS counter" onDone={(s) => { setStaff(s); load(); }} />;
  if (!state) return <main className="p-6 text-stone-500">Loading…</main>;

  const place = async () => {
    const { ok, data, queued } = await staffPost({
      action: "manualOrder", tableId: tableId ? Number(tableId) : undefined,
      guestName: tableId ? "Counter order" : "Takeaway",
      idempotencyKey: `pos-${Date.now()}`,
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: [] })),
    }, "POS order");
    if (queued) { setMsg("Offline — order queued and will sync."); setCart([]); return; }
    if (!ok) { setMsg((data as { error?: string }).error ?? "Order failed"); return; }
    const o = (data as { order: { id: number; totalCents: number } }).order;
    setLastOrder(o); setCart([]); setMsg(`Order #${o.id} sent to the kitchen.`);
    load();
  };
  const payLast = async (method: string) => {
    if (!lastOrder) return;
    const { ok } = await staffPost({ action: "posPay", orderId: lastOrder.id, method, idempotencyKey: `pospay-${lastOrder.id}` }, "POS payment");
    if (ok) { setMsg(`Order #${lastOrder.id} paid by ${method === "cash" ? "cash" : "card (simulated)"}. Receipt printed (simulated).`); setLastOrder(null); }
  };

  return (
    <main className="min-h-screen bg-stone-50">
      <OfflineBanner />
      <header className="bg-white border-b border-stone-200 px-4 py-3 flex items-center gap-3">
        <h1 className="font-display text-xl">POS counter</h1>
        <span className="text-sm text-stone-500">{staff.name}</span>
        <a href="/staff" className="ml-auto text-sm px-3 py-1.5 border border-stone-300 rounded-lg bg-white">Floor</a>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-stone-100 border border-stone-200 rounded-lg px-3 py-2">{msg}</p>}
      <div className="grid lg:grid-cols-[1fr_340px] gap-4 p-4 items-start">
        <div className="grid gap-4">
          {state.menu.map((c) => (
            <section key={c.id}>
              <h2 className="text-sm font-medium text-stone-500 mb-2">{c.name}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2">
                {c.items.map((i) => (
                  <button key={i.id} disabled={i.is86ed === 1}
                    onClick={() => setCart((prev) => { const ex = prev.find((l) => l.itemId === i.id); return ex ? prev.map((l) => l.itemId === i.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { itemId: i.id, qty: 1 }]; })}
                    className="bg-white border border-stone-200 rounded-xl p-2.5 text-left disabled:opacity-40">
                    {i.photoUrl && <img src={i.photoUrl} alt="" className="w-full h-20 object-cover rounded-lg mb-1.5" />}
                    <div className="text-sm font-medium leading-tight">{i.name}</div>
                    <div className="text-sm text-stone-500">{money(i.priceCents)}</div>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </div>
        <aside className="bg-white border border-stone-200 rounded-xl p-4 lg:sticky lg:top-4 text-sm">
          <h2 className="font-medium mb-2">Current order</h2>
          <label className="block mb-2">For
            <select value={tableId} onChange={(e) => setTableId(e.target.value)} className="mt-1 w-full border border-stone-300 rounded-lg px-2 py-2">
              <option value="">Counter / takeaway</option>
              {state.floor.filter((f) => f.sessionId).map((f) => <option key={f.primaryTableId} value={f.primaryTableId}>{f.label} (session open)</option>)}
            </select>
          </label>
          {cart.length === 0 && <p className="text-stone-500">Tap items to build the order.</p>}
          <div className="grid gap-1">
            {cart.map((l) => {
              const item = flat.find((i) => i.id === l.itemId);
              return <div key={l.itemId} className="flex justify-between items-center">
                <span>{item?.name}</span>
                <span className="flex items-center gap-2">
                  <button onClick={() => setCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: Math.max(0, x.qty - 1) } : x).filter((x) => x.qty > 0))} className="px-2 border border-stone-200 rounded">−</button>
                  {l.qty}
                  <button onClick={() => setCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: x.qty + 1 } : x))} className="px-2 border border-stone-200 rounded">+</button>
                  <span className="w-14 text-right">{money((item?.priceCents ?? 0) * l.qty)}</span>
                </span>
              </div>;
            })}
          </div>
          <div className="flex justify-between font-medium border-t border-stone-100 mt-2 pt-2"><span>Items total (tax added on the bill)</span><span>{money(total)}</span></div>
          <button disabled={!cart.length} onClick={place} className="w-full mt-3 py-2.5 bg-stone-900 text-white rounded-lg font-medium disabled:opacity-40">Send to kitchen</button>
          {lastOrder && (
            <div className="mt-3 border-t border-stone-100 pt-3 grid gap-2">
              <div className="flex justify-between"><span>Order #{lastOrder.id}</span><span className="font-medium">{money(lastOrder.totalCents)}</span></div>
              <button onClick={() => payLast("card")} className="w-full py-2 border border-stone-300 rounded-lg">Take card (simulated)</button>
              <button onClick={() => payLast("cash")} className="w-full py-2 border border-stone-300 rounded-lg">Take cash</button>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
