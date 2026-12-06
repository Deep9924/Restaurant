"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { guestApi } from "@/lib/client/api";
import { deviceId } from "@/lib/client/device";
import type { GuestCartLine, GuestState, MenuItem } from "@/lib/client/types";
import { cardCls, inputCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import { MenuHero } from "@/components/guest/MenuHero";
import { GuestNav, type GuestView } from "@/components/guest/GuestNav";
import { CategoryRail } from "@/components/guest/CategoryRail";
import { DishCard } from "@/components/guest/DishCard";
import { ItemSheet } from "@/components/guest/ItemSheet";
import { CartBar } from "@/components/guest/CartBar";
import { OrderTracker } from "@/components/guest/OrderTracker";
import { BillPanel } from "@/components/guest/BillPanel";
import { DonePanel } from "@/components/guest/DonePanel";

export default function GuestPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<GuestState | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [cart, setCart] = useState<GuestCartLine[]>([]);
  const [detail, setDetail] = useState<MenuItem | null>(null);
  const [view, setView] = useState<GuestView>("menu");
  const [msg, setMsg] = useState("");
  const [reward, setReward] = useState<{ code: string; points: number } | null>(null);
  const [activeCat, setActiveCat] = useState<number | null>(null);
  const devRef = useRef("");

  const load = useCallback(async () => {
    const dev = deviceId(); devRef.current = dev;
    const { ok, data } = await guestApi(token).load(dev);
    if (!ok) { setErr((data as { error?: string }).error ?? "Could not load this table"); return; }
    setState(data as unknown as GuestState);
  }, [token]);

  useEffect(() => {
    load();
    const savedName = localStorage.getItem(`tt_name_${token}`); if (savedName) setName(savedName);
    try { setCart(JSON.parse(localStorage.getItem(`tt_cart_${token}`) ?? "[]")); } catch { /* ignore */ }
    const id = setInterval(load, 5000);
    return () => clearInterval(id);
  }, [load, token]);

  useEffect(() => { localStorage.setItem(`tt_cart_${token}`, JSON.stringify(cart)); }, [cart, token]);

  // Highlight the category the guest is currently browsing.
  useEffect(() => {
    if (!state || view !== "menu") return;
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActiveCat(Number(e.target.id.replace("cat-", "")));
    }, { rootMargin: "-72px 0px -55% 0px" });
    state.menu.forEach((c) => { const el = document.getElementById(`cat-${c.id}`); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [state, view]);

  const post = async (body: Record<string, unknown>) => {
    const { ok, data } = await guestApi(token).post(body);
    return { ok, data };
  };

  const cartTotal = useMemo(() => cart.reduce((a, l) => a + l.unitCents * l.qty, 0), [cart]);
  const cartCount = useMemo(() => cart.reduce((a, l) => a + l.qty, 0), [cart]);
  const photoById = useMemo(() => {
    const m = new Map<number, string>();
    state?.menu.forEach((c) => c.items.forEach((i) => m.set(i.id, i.photoUrl)));
    return m;
  }, [state]);
  const brand = state?.restaurant.primaryColor ?? "#b3401e";

  if (err) return (
    <main className="min-h-screen flex items-center justify-center p-6">
      <div className={`${cardCls} p-6 max-w-sm w-full text-center animate-rise`}>
        <h1 className="font-display text-2xl mb-2">Table not found</h1>
        <p className="text-sm text-stone-500">{err}</p>
      </div>
    </main>
  );
  if (!state) return (
    <main className="max-w-md mx-auto min-h-screen" aria-label="Loading">
      <div className="skeleton h-52 w-full !rounded-none" />
      <div className="px-4 -mt-6 relative"><div className="skeleton h-24 w-full" /></div>
      <div className="px-4 mt-5 grid gap-3"><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /></div>
    </main>
  );
  const r = state.restaurant;
  const sessionOpen = Boolean(state.session);

  const submitOrder = async () => {
    if (!name.trim()) { setMsg("Add your name first so the table can see who ordered what."); return; }
    localStorage.setItem(`tt_name_${token}`, name.trim());
    const { ok, data } = await post({
      action: "order", guestName: name.trim(), deviceId: devRef.current,
      idempotencyKey: `g-${devRef.current}-${Date.now()}`,
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, instructions: l.instructions, allergenNote: l.allergenNote })),
    });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Order could not be sent"); return; }
    setCart([]); setMsg(""); notifySuccess("Order sent — waiting for staff to confirm it.", "order-placed"); setView("orders"); load();
  };

  const callWaiter = async (reason: string) => {
    const { ok, data } = await post({ action: "call", reason });
    setMsg(ok ? "Staff have been called." : ((data as { error?: string }).error ?? "Could not call staff"));
    load();
  };

  return (
    <main className={`max-w-md mx-auto min-h-screen bg-[#faf8f5] ${view === "menu" && cart.length > 0 ? "pb-48" : "pb-16"}`}>
      <MenuHero restaurant={r} tableLabel={state.tableLabel} sessionOpen={sessionOpen} msg={msg} />
      <GuestNav view={view} onView={setView} onCallWaiter={callWaiter} />

      {view === "menu" && (
        <>
          <div className="px-4 mt-4">
            <label className="block text-sm font-medium text-stone-700 mb-1.5" htmlFor="guest-name">Your name <span className="font-normal text-stone-400">(shown on your orders)</span></label>
            <input id="guest-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex" className={inputCls} />
          </div>
          <CategoryRail menu={state.menu} activeCat={activeCat} brand={brand} onSelect={setActiveCat} />
          {state.menu.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="px-4 mt-6 scroll-mt-20">
              <h2 className="font-display text-[22px] leading-tight mb-3">{c.name}</h2>
              <div className="grid gap-3">
                {c.items.map((item) => (
                  <DishCard key={item.id} item={item} interactive={sessionOpen} onOpen={setDetail} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {view === "orders" && (
        <OrderTracker orders={state.tableOrders ?? []} photoById={photoById} brand={brand} onCall={callWaiter} />
      )}

      {view === "bill" && state.bill && (
        <BillPanel state={state} post={post} onPaid={() => { setView("done"); load(); }} reload={load} />
      )}
      {view === "done" && (
        <DonePanel restaurant={r} post={post} reward={reward} setReward={setReward} />
      )}

      {view === "menu" && cart.length > 0 && (
        <CartBar cart={cart} cartCount={cartCount} cartTotal={cartTotal} sessionOpen={sessionOpen} brand={brand}
          onRemove={(key) => setCart(cart.filter((x) => x.key !== key))} onSubmit={submitOrder} />
      )}

      {detail && (
        <ItemSheet item={detail} brand={brand} onClose={() => setDetail(null)}
          onAdd={(line) => { setCart([...cart, line]); setDetail(null); }} />
      )}
    </main>
  );
}
