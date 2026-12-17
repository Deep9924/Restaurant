"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { staffApi } from "@/lib/client/api";
import { usePoll } from "@/lib/client/hooks";
import { staffPost } from "@/lib/client/offline";
import type { StaffState } from "@/lib/client/types";
import { btnSmOutline, SkeletonRows } from "@/components/shared/primitives";
import { PinLogin } from "@/components/shared/PinLogin";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { TestingBanner } from "@/components/shared/TestingBanner";
import { PosMenuGrid, type PosCartLine } from "@/components/pos/PosMenuGrid";
import { PosCartPanel } from "@/components/pos/PosCartPanel";

export default function PosPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<StaffState | null>(null);
  const [cart, setCart] = useState<PosCartLine[]>([]);
  const [tableId, setTableId] = useState("");
  const [lastOrder, setLastOrder] = useState<{ id: number; totalCents: number } | null>(null);
  const [payAmount, setPayAmount] = useState("");
  const [tipCents, setTipCents] = useState(0);
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { status, data } = await staffApi.load();
    if (status === 401) { setStaff(null); return; }
    if (data) { setState(data as unknown as StaffState); setStaff((data as unknown as StaffState).staff); }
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
  const payLast = async (method: string, amountCents?: number) => {
    if (!lastOrder) return;
    const { ok, queued } = await staffPost({ action: amountCents && amountCents < lastOrder.totalCents ? "posSplitPay" : "posPay", orderId: lastOrder.id, method, amountCents: amountCents || undefined, tipCents, idempotencyKey: `pospay-${lastOrder.id}-${amountCents || lastOrder.totalCents}-${tipCents}` }, "POS payment");
    // A queued (offline) payment is NOT a paid order yet — never announce
    // it as paid until the server has confirmed it.
    if (queued) { setMsg("Offline — payment queued and will sync when you reconnect. It is not confirmed yet."); return; }
    if (ok) { setMsg(`Order #${lastOrder.id} payment recorded by ${method === "cash" ? "cash" : "card (simulated)"}.`); setPayAmount(""); setTipCents(0); if (!amountCents || amountCents >= lastOrder.totalCents) setLastOrder(null); }
  };

  return (
    <main className="min-h-screen bg-stone-50">
      <OfflineBanner />
      {state.testingMode && <TestingBanner />}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex items-center gap-3">
        <h1 className="font-display text-xl">POS counter</h1>
        <span className="text-[13px] text-stone-500">{staff.name}</span>
        <a href="/staff" className={`ml-auto ${btnSmOutline}`}>Floor</a>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-stone-100 border border-stone-200 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}
      <div className="grid lg:grid-cols-[1fr_340px] gap-4 p-4 items-start">
        <PosMenuGrid menu={state.menu} cart={cart}
          onAdd={(i) => setCart((prev) => { const ex = prev.find((l) => l.itemId === i.id); return ex ? prev.map((l) => l.itemId === i.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { itemId: i.id, qty: 1 }]; })} />
        <PosCartPanel cart={cart} flat={flat} floor={state.floor} tableId={tableId} total={total} lastOrder={lastOrder}
          onTable={setTableId} onCart={setCart} onPlace={place} onPayLast={payLast} payAmount={payAmount} onPayAmount={setPayAmount} tipCents={tipCents} onTip={setTipCents} />
      </div>
    </main>
  );
}
