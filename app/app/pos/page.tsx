"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { money, usePoll, PinLogin, OfflineBanner, staffPost, btnSmOutline, cardCls, sectionTitleCls, SkeletonRows } from "@/app/_ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Minus, Plus } from "lucide-react";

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
  if (!state) return <main className="min-h-screen bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={4} /></div></main>;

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
    const { ok, queued } = await staffPost({ action: "posPay", orderId: lastOrder.id, method, idempotencyKey: `pospay-${lastOrder.id}` }, "POS payment");
    // A queued (offline) payment is NOT a paid order yet — never announce
    // it as paid until the server has confirmed it.
    if (queued) { setMsg("Offline — payment queued and will sync when you reconnect. It is not confirmed yet."); return; }
    if (ok) { setMsg(`Order #${lastOrder.id} paid by ${method === "cash" ? "cash" : "card (simulated)"}. Receipt printed (simulated).`); setLastOrder(null); }
  };

  return (
    <main className="min-h-screen bg-stone-50">
      <OfflineBanner />
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex items-center gap-3">
        <h1 className="font-display text-[22px]">POS counter</h1>
        <span className="text-sm text-stone-500">{staff.name}</span>
        <a href="/staff" className={`ml-auto ${btnSmOutline}`}>Floor</a>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-stone-100 border border-stone-200 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}
      <div className="grid lg:grid-cols-[1fr_340px] gap-4 p-4 items-start">
        <div className="grid gap-5">
          {state.menu.map((c) => (
            <section key={c.id}>
              <h2 className={`${sectionTitleCls} mb-2.5`}>{c.name}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-2.5">
                {c.items.map((i) => {
                  const inCart = cart.find((l) => l.itemId === i.id)?.qty ?? 0;
                  return (
                    <button key={i.id} disabled={i.is86ed === 1}
                      onClick={() => setCart((prev) => { const ex = prev.find((l) => l.itemId === i.id); return ex ? prev.map((l) => l.itemId === i.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { itemId: i.id, qty: 1 }]; })}
                      className={`${cardCls} relative p-2.5 text-left transition duration-150 active:scale-[0.98] disabled:active:scale-100 ${i.is86ed === 1 ? "opacity-50" : ""}`}>
                      {i.photoUrl && (
                        <span className="relative block mb-2">
                          <img src={i.photoUrl} alt="" loading="lazy" className={`w-full h-24 object-cover rounded-lg ${i.is86ed === 1 ? "grayscale" : ""}`} />
                          {inCart > 0 && <span className="absolute top-1.5 right-1.5 min-w-6 h-6 px-1 rounded-full bg-stone-900 text-white text-xs font-bold flex items-center justify-center tabular-nums">{inCart}</span>}
                          {i.is86ed === 1 && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
                        </span>
                      )}
                      <div className="text-sm font-medium leading-snug min-h-10">{i.name}</div>
                      <div className="text-sm text-stone-500 tabular-nums">{money(i.priceCents)}</div>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
        <aside className={`${cardCls} p-5 lg:sticky lg:top-[68px] text-sm`}>
          <h2 className="font-display text-lg mb-3">Current order</h2>
          <div className="mb-3"><span className="block text-sm font-medium text-stone-700 mb-1.5">For</span>
            <Select value={tableId || "counter"} onValueChange={(v) => setTableId(v === "counter" ? "" : v)}>
              <SelectTrigger aria-label="Order destination">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="counter">Counter / takeaway</SelectItem>
                {state.floor.filter((f) => f.sessionId).map((f) => <SelectItem key={f.primaryTableId} value={String(f.primaryTableId)}>{f.label} (session open)</SelectItem>)}
              </SelectContent>
            </Select>
          </div>
          {cart.length === 0 && <p className="text-stone-500 py-2">Tap items to build the order.</p>}
          <div className="grid gap-2.5">
            {cart.map((l) => {
              const item = flat.find((i) => i.id === l.itemId);
              return <div key={l.itemId} className="flex justify-between items-center gap-2">
                <span className="flex-1 min-w-0 truncate">{item?.name}</span>
                <span className="flex items-center gap-1.5 shrink-0">
                  <button onClick={() => setCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: Math.max(0, x.qty - 1) } : x).filter((x) => x.qty > 0))} className="w-9 h-9 flex items-center justify-center border border-stone-300 rounded-lg transition active:bg-stone-100" aria-label="One less"><Minus className="w-4 h-4" /></button>
                  <span className="w-6 text-center font-medium tabular-nums">{l.qty}</span>
                  <button onClick={() => setCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: x.qty + 1 } : x))} className="w-9 h-9 flex items-center justify-center border border-stone-300 rounded-lg transition active:bg-stone-100" aria-label="One more"><Plus className="w-4 h-4" /></button>
                  <span className="w-16 text-right tabular-nums font-medium">{money((item?.priceCents ?? 0) * l.qty)}</span>
                </span>
              </div>;
            })}
          </div>
          <div className="flex justify-between items-baseline font-semibold border-t border-stone-100 mt-3 pt-3"><span>Items total <span className="block text-xs font-normal text-stone-400">Tax is added on the bill</span></span><span className="text-lg tabular-nums">{money(total)}</span></div>
          <button disabled={!cart.length} onClick={place} className="w-full mt-3 min-h-12 rounded-xl bg-stone-900 text-white font-semibold transition duration-150 hover:bg-stone-800 active:bg-stone-700 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100">Send to kitchen</button>
          {lastOrder && (
            <div className="mt-4 border-t border-stone-100 pt-4 grid gap-2 animate-rise">
              <div className="flex justify-between"><span>Order #{lastOrder.id}</span><span className="font-semibold tabular-nums">{money(lastOrder.totalCents)}</span></div>
              <button onClick={() => payLast("card")} className="w-full min-h-11 border border-stone-300 rounded-xl font-medium transition duration-150 hover:border-stone-400 active:scale-[0.98]">Take card (simulated)</button>
              <button onClick={() => payLast("cash")} className="w-full min-h-11 border border-stone-300 rounded-xl font-medium transition duration-150 hover:border-stone-400 active:scale-[0.98]">Take cash</button>
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
