"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { guestApi } from "@/lib/client/api";
import { deviceId } from "@/lib/client/device";
import type { GuestCartLine, GuestState, MenuItem } from "@/lib/client/types";
import { cardCls } from "@/components/shared/primitives";
import { notifyError, notifySuccess } from "@/components/shared/notify";
import { MenuHero } from "@/components/guest/MenuHero";
import { GuestNav, type GuestView } from "@/components/guest/GuestNav";
import { CategoryRail } from "@/components/guest/CategoryRail";
import { MenuSections } from "@/components/guest/MenuSections";
import { MenuSearch, MENU_SEARCH_MIN_ITEMS } from "@/components/guest/MenuSearch";
import AssistantChat from "@/components/guest/AssistantChat";
import { DishCard } from "@/components/guest/DishCard";
import { ItemSheet } from "@/components/guest/ItemSheet";
import { CartBar } from "@/components/guest/CartBar";
import { CartSheet } from "@/components/guest/CartSheet";
import { OrderTracker } from "@/components/guest/OrderTracker";
import { BillPanel } from "@/components/guest/BillPanel";
import { DonePanel } from "@/components/guest/DonePanel";

/** Two lines are "the same" when dish, options and notes all match —
    adding the same thing twice merges quantities instead of stacking
    duplicate lines. */
function sameLine(a: GuestCartLine, b: GuestCartLine) {
  return a.itemId === b.itemId
    && [...a.modifierIds].sort((x, y) => x - y).join(",") === [...b.modifierIds].sort((x, y) => x - y).join(",")
    && a.instructions === b.instructions && a.allergenNote === b.allergenNote;
}

export default function GuestPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<GuestState | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState(false);
  const [cart, setCart] = useState<GuestCartLine[]>([]);
  const [detail, setDetail] = useState<MenuItem | null>(null);
  const [editingLine, setEditingLine] = useState<GuestCartLine | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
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
  const itemById = useMemo(() => {
    const m = new Map<number, MenuItem>();
    state?.menu.forEach((c) => c.items.forEach((i) => m.set(i.id, i)));
    return m;
  }, [state]);
  const brand = state?.restaurant.primaryColor ?? "#b3401e";

  if (err) return (
    <main className="min-h-dvh flex items-center justify-center p-6">
      <div className={`${cardCls} p-6 max-w-sm w-full text-center animate-rise`}>
        <h1 className="font-display text-2xl mb-2">Table not found</h1>
        <p className="text-sm text-stone-500">{err}</p>
      </div>
    </main>
  );
  if (!state) return (
    <main className="max-w-md mx-auto min-h-dvh" aria-label="Loading">
      <div className="skeleton h-52 w-full !rounded-none" />
      <div className="px-4 -mt-6 relative"><div className="skeleton h-24 w-full" /></div>
      <div className="px-4 mt-5 grid gap-3"><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /></div>
    </main>
  );
  const r = state.restaurant;
  const sessionOpen = Boolean(state.session);

  /* ---- Cart operations: the cart is fully editable until it is sent. ---- */
  const addLine = (line: GuestCartLine) => {
    setCart((prev) => {
      const ex = prev.find((l) => sameLine(l, line));
      return ex ? prev.map((l) => l.key === ex.key ? { ...l, qty: Math.min(20, l.qty + line.qty) } : l) : [...prev, line];
    });
  };
  const setLineQty = (key: string, qty: number) => {
    setCart((prev) => qty <= 0 ? prev.filter((l) => l.key !== key) : prev.map((l) => l.key === key ? { ...l, qty: Math.min(20, qty) } : l));
  };
  const saveLine = (line: GuestCartLine) => {
    setCart((prev) => {
      const others = prev.filter((l) => l.key !== line.key);
      const clash = others.find((l) => sameLine(l, line));
      if (clash) return others.map((l) => l.key === clash.key ? { ...l, qty: Math.min(20, l.qty + line.qty) } : l);
      return prev.map((l) => l.key === line.key ? line : l);
    });
    setEditingLine(null); setDetail(null);
  };
  /** Card quick controls for option-free dishes: key null = add a plain line. */
  const quickQty = (item: MenuItem, key: string | null, qty: number) => {
    if (key) { setLineQty(key, qty); return; }
    addLine({ key: `${item.id}-plain`, itemId: item.id, name: item.name, unitCents: item.effectivePriceCents ?? item.priceCents, qty, modifierIds: [], modifierNames: [], instructions: "", allergenNote: "" });
  };
  const plainKeyFor = (item: MenuItem): string | null => {
    if (item.modifierGroups.length > 0) return null;
    return cart.find((l) => l.itemId === item.id && l.modifierIds.length === 0 && !l.instructions && !l.allergenNote)?.key ?? null;
  };
  const inCartQty = (itemId: number) => cart.filter((l) => l.itemId === itemId).reduce((a, l) => a + l.qty, 0);

  /** "Order this again": rebuild a past order's lines against the current
      menu, matching saved modifier names to live options. */
  const reorder = (order: NonNullable<GuestState["tableOrders"]>[number]) => {
    const skipped: string[] = [];
    let added = 0;
    for (const i of order.items) {
      const item = i.menuItemId ? itemById.get(i.menuItemId) : undefined;
      if (!item || item.is86ed === 1) { skipped.push(i.nameSnapshot); continue; }
      const modIds: number[] = []; const modNames: string[] = []; let unit = item.effectivePriceCents ?? item.priceCents; let okLine = true;
      for (const m of i.modifiers) {
        let found: { id: number; name: string; priceDeltaCents: number } | undefined;
        for (const g of item.modifierGroups) { found = g.options.find((o) => o.name === m.name) ?? found; if (found) break; }
        if (!found) { okLine = false; break; }
        modIds.push(found.id); modNames.push(found.name); unit += found.priceDeltaCents;
      }
      if (!okLine) { skipped.push(i.nameSnapshot); continue; }
      addLine({ key: `${item.id}-${Date.now()}-${added}`, itemId: item.id, name: item.name, unitCents: unit, qty: i.qty, modifierIds: modIds, modifierNames: modNames, instructions: "", allergenNote: "" });
      added++;
    }
    if (added > 0) { notifySuccess("Added to your order — review and send when ready.", "reorder"); setView("menu"); setCartOpen(true); }
    if (skipped.length) notifyError(`No longer available: ${[...new Set(skipped)].join(", ")}`, "reorder-skip");
    if (!added && !skipped.length) notifyError("Nothing could be re-added.", "reorder-none");
  };

  const submitOrder = async () => {
    if (!name.trim()) { setNameError(true); return; }
    setNameError(false);
    localStorage.setItem(`tt_name_${token}`, name.trim());
    const { ok, data } = await post({
      action: "order", guestName: name.trim(), deviceId: devRef.current,
      idempotencyKey: `g-${devRef.current}-${Date.now()}`,
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, instructions: l.instructions, allergenNote: l.allergenNote })),
    });
    if (!ok) { notifyError((data as { error?: string }).error ?? "Order could not be sent", "order-fail"); return; }
    setCart([]); setCartOpen(false); notifySuccess(state?.restaurant.orderReviewMode === "manual" ? "Order sent — waiting for staff to confirm it." : "Order sent — the kitchen has it.", "order-placed"); setView("orders"); load();
  };

  const callWaiter = async (reason: string) => {
    const { ok, data } = await post({ action: "call", reason });
    setMsg(ok ? "Staff have been called." : ((data as { error?: string }).error ?? "Could not call staff"));
    load();
  };

  const editingItem = editingLine ? itemById.get(editingLine.itemId) ?? null : null;

  return (
    <main data-preset={r.themePreset ?? "classic"} className={`max-w-md sm:max-w-2xl lg:max-w-6xl xl:max-w-[1280px] mx-auto min-h-dvh bg-[#faf8f5] ${view === "menu" && cart.length > 0 ? "pb-28" : "pb-16"}`}>
      <MenuHero restaurant={r} tableLabel={state.tableLabel} sessionOpen={sessionOpen} msg={msg} />
      <GuestNav view={view} dueCents={state.bill?.dueCents ?? 0} onView={setView} onCallWaiter={callWaiter} />

      {view === "menu" && (
        <>
          {state.menu.reduce((a, c) => a + c.items.length, 0) >= MENU_SEARCH_MIN_ITEMS && (
            <MenuSearch scopeParam={`t=${token}`} onPick={(id) => { const it = itemById.get(id); if (it) setDetail(it); }} />
          )}
          <CategoryRail menu={state.menu} activeCat={activeCat} brand={brand} onSelect={setActiveCat} />
          <MenuSections menu={state.menu} canOrder={sessionOpen} wide xl3
            inCartQty={inCartQty} plainKeyFor={plainKeyFor} onOpen={setDetail}
            onQuickQty={(item, key, qty) => quickQty(item, key, qty)} />
          {state.menu.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="px-4 lg:px-6 mt-6 lg:mt-8 scroll-mt-20">
              <h2 className="font-display text-[22px] leading-tight mb-3">{c.name}</h2>
              <div className="grid gap-3 lg:gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {c.items.map((item) => (
                  <DishCard key={item.id} item={item} canOrder={sessionOpen}
                    inCartQty={inCartQty(item.id)} plainLineKey={plainKeyFor(item)}
                    onOpen={setDetail}
                    onQuickQty={(key, qty) => quickQty(item, key, qty)} />
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {view === "orders" && (
        <OrderTracker orders={state.tableOrders ?? []} photoById={photoById} brand={brand} onCall={callWaiter}
          canOrder={sessionOpen} onReorder={reorder} />
      )}

      {view === "bill" && state.bill && (
        <BillPanel state={state} post={post} onPaid={() => { setView("done"); load(); }} reload={load} />
      )}
      {view === "done" && (
        <DonePanel restaurant={r} post={post} reward={reward} setReward={setReward} />
      )}

      {view === "menu" && cart.length > 0 && (
        <CartBar cartCount={cartCount} cartTotal={cartTotal} brand={brand} onReview={() => setCartOpen(true)} />
      )}
      {r.assistantEnabled && (
        <AssistantChat restaurantName={r.name} brand={brand} scopeParam={`t=${token}`}
          raised={view === "menu" && cart.length > 0} raisedLg={view === "menu" && cart.length > 0}
          persistKey={`guest-${token}-${state.session?.id ?? "none"}`} clearOnKeyChange
          onPick={(id) => { const it = itemById.get(id); if (it) setDetail(it); }} />
      )}

      {cartOpen && cart.length > 0 && (
        <CartSheet cart={cart} cartTotal={cartTotal} name={name} nameError={nameError} brand={brand}
          onName={(v) => { setName(v); if (v.trim()) setNameError(false); }}
          onQty={setLineQty}
          onEdit={(line) => { setCartOpen(false); setEditingLine(line); }}
          onSubmit={submitOrder}
          onClose={() => setCartOpen(false)} />
      )}

      {(detail || editingItem) && (
        <ItemSheet item={(editingItem ?? detail)!} brand={brand} canOrder={sessionOpen}
          initial={editingLine}
          onClose={() => { setDetail(null); setEditingLine(null); }}
          onAdd={(line) => { addLine(line); setDetail(null); }}
          onSave={saveLine} />
      )}
    </main>
  );
}
