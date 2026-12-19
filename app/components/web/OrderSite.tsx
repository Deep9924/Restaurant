"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { webApiFor } from "@/lib/client/api";
import { deviceId } from "@/lib/client/device";
import { calcTax } from "@/lib/core/tax";
import { presetOf } from "@/lib/theme";
import type { GuestCartLine, MenuItem, WebFeeQuote, WebOrder, WebView } from "@/lib/client/types";
import { money } from "@/components/shared/format";
import { notifyError, notifySuccess } from "@/components/shared/notify";
import { MenuHero } from "@/components/guest/MenuHero";
import { CategoryRail } from "@/components/guest/CategoryRail";
import { MenuSections } from "@/components/guest/MenuSections";
import { MenuSearch, MENU_SEARCH_MIN_ITEMS } from "@/components/guest/MenuSearch";
import AssistantChat from "@/components/guest/AssistantChat";
import { DishCard } from "@/components/guest/DishCard";
import { ItemSheet } from "@/components/guest/ItemSheet";
import { CartBar } from "@/components/guest/CartBar";
import { OrderTypeCard, type WebOrderMode } from "@/components/web/OrderTypeCard";
import { OrderStatusPanel } from "@/components/web/OrderStatusPanel";
import { CartPanel } from "@/components/web/CartPanel";
import { CheckoutFlow } from "@/components/web/CheckoutFlow";
import type { PickedAddress } from "@/components/shared/AddressAutocomplete";
import { allocateDiscount, discountFor } from "@/lib/core/promo";
import { useOverlayOpen } from "@/lib/client/overlay";
import { cardCls } from "@/components/shared/primitives";
import { WEEKDAYS, fmtTime, openState } from "@/lib/client/hours";
import { ChevronDown } from "lucide-react";

/** The restaurant website-ordering experience (scope §20): ONE component
    serves the tenant's own host (/order), the platform-hosted tenant
    site (/site/<slug>) and the embed widget (/embed/<slug>) — same menu,
    same cart, same pay-first checkout, themed by the tenant's preset.
    Carts and in-flight orders are stored per tenant so two restaurants
    open on the same phone never share a cart. */

/** Same line-merging rule as the table guest flow: identical dish +
    options + notes merge quantities instead of stacking duplicates. */
function sameLine(a: GuestCartLine, b: GuestCartLine) {
  return a.itemId === b.itemId
    && [...a.modifierIds].sort((x, y) => x - y).join(",") === [...b.modifierIds].sort((x, y) => x - y).join(",")
    && a.instructions === b.instructions && a.allergenNote === b.allergenNote;
}

type PlacedRef = { id: number; accessKey: string };

export default function OrderSite({ tenantSlug, embed = false }: { tenantSlug?: string; embed?: boolean }) {
  const api = useMemo(() => webApiFor(tenantSlug), [tenantSlug]);
  const storeKey = tenantSlug ?? "host";
  const [view, setView] = useState<WebView | null>(null);
  const [cart, setCart] = useState<GuestCartLine[]>([]);
  const [detail, setDetail] = useState<MenuItem | null>(null);
  const [editingLine, setEditingLine] = useState<GuestCartLine | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [name, setName] = useState("");
  const [nameError, setNameError] = useState(false);
  const [phone, setPhone] = useState("");
  const [promoInput, setPromoInput] = useState("");
  const [promoApplied, setPromoApplied] = useState<{ code: string; kind: string; value: number } | null>(null);
  const [promoError, setPromoError] = useState("");
  const [promoBusy, setPromoBusy] = useState(false);
  const [activeCat, setActiveCat] = useState<number | null>(null);

  const [mode, setMode] = useState<WebOrderMode>("delivery");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [pickedAddr, setPickedAddr] = useState<PickedAddress | null>(null);
  const [fee, setFee] = useState<WebFeeQuote | null>(null);
  const feeSeq = useRef(0);
  const [hoursOpen, setHoursOpen] = useState(false);

  const checkoutStepRef = useRef(1);
  const [placed, setPlaced] = useState<PlacedRef | null>(null);
  const [order, setOrder] = useState<WebOrder | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState("");
  const orderKeyRef = useRef<string | null>(null);

  const load = useCallback(async () => {
    const { data } = await api.load();
    if (data) setView(data as unknown as WebView);
  }, [api]);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    const savedName = localStorage.getItem(`tt_name_web_${storeKey}`); if (savedName) setName(savedName);
    const savedPhone = localStorage.getItem(`tt_phone_web_${storeKey}`); if (savedPhone) setPhone(savedPhone);
    // A returning guest's delivery address is restored and prefilled at
    // checkout (as the formatted block) — never demanded up front.
    try {
      const a = JSON.parse(localStorage.getItem(`tt_addr_web_${storeKey}`) ?? "null") as PickedAddress | null;
      if (a?.address) { setAddress(a.address); setPickedAddr(a); if (typeof a.lat === "number" && typeof a.lng === "number") setCoords({ lat: a.lat, lng: a.lng }); }
    } catch { /* ignore */ }
    try { setCart(JSON.parse(localStorage.getItem(`tt_cart_web_${storeKey}`) ?? "[]")); } catch { /* ignore */ }
    try {
      const p = JSON.parse(localStorage.getItem(`tt_web_order_${storeKey}`) ?? "null") as PlacedRef | null;
      if (p?.id && p?.accessKey) setPlaced(p);
    } catch { /* ignore */ }
  }, [storeKey]);
  useEffect(() => { localStorage.setItem(`tt_cart_web_${storeKey}`, JSON.stringify(cart)); }, [cart, storeKey]);

  // The stepped checkout is a full-screen flow, not a sheet, but it
  // owns the screen the same way: register it in the shared overlay
  // signal so the floating Ask button hides for its whole life and
  // returns when the guest backs out of checkout.
  useOverlayOpen(checkout && !placed);

  /* ---- Live status for a placed order (also restores after a refresh,
     so a guest who left mid-payment comes back to the same order). ---- */
  const refreshOrder = useCallback(async (p: PlacedRef) => {
    const { ok, data } = await api.orderStatus(p.id, p.accessKey);
    if (ok) setOrder((data as { order?: WebOrder }).order ?? null);
  }, [api]);
  useEffect(() => {
    if (!placed) return;
    refreshOrder(placed);
    const id = setInterval(() => refreshOrder(placed), 4000);
    return () => clearInterval(id);
  }, [placed, refreshOrder]);

  // Highlight the category the guest is currently browsing (same as the
  // table menu's scroll-spy).
  useEffect(() => {
    if (!view || placed) return;
    const obs = new IntersectionObserver((entries) => {
      for (const e of entries) if (e.isIntersecting) setActiveCat(Number(e.target.id.replace("cat-", "")));
    }, { rootMargin: "-72px 0px -55% 0px" });
    view.menu.forEach((c) => { const el = document.getElementById(`cat-${c.id}`); if (el) obs.observe(el); });
    return () => obs.disconnect();
  }, [view, placed]);

  const itemById = useMemo(() => {
    const m = new Map<number, MenuItem>();
    view?.menu.forEach((c) => c.items.forEach((i) => m.set(i.id, i)));
    return m;
  }, [view]);

  const cartTotal = useMemo(() => cart.reduce((a, l) => a + l.unitCents * l.qty, 0), [cart]);
  const cartCount = useMemo(() => cart.reduce((a, l) => a + l.qty, 0), [cart]);
  // Promo discount (scope §27): off the subtotal BEFORE tax; the tax
  // below is computed on the pro-rata discounted line amounts — the
  // exact math the server applies authoritatively at submit.
  const discount = useMemo(() => (promoApplied ? discountFor(cartTotal, promoApplied.kind, promoApplied.value) : 0), [promoApplied, cartTotal]);
  // Exact pre-pay tax, computed with the server's own algorithm and the
  // restaurant's rates; the server re-prices authoritatively at submit.
  const tax = useMemo(() => {
    if (!view) return { gstCents: 0, pstCents: 0, taxCents: 0 };
    const amounts = cart.map((l) => l.unitCents * l.qty);
    const discounted = discount > 0 ? allocateDiscount(amounts, discount) : amounts;
    return calcTax(cart.map((l, i) => ({ amountCents: discounted[i], isAlcohol: itemById.get(l.itemId)?.isAlcohol === 1 })), view.tax.gstBps, view.tax.pstBps, view.tax.liquorBps);
  }, [cart, view, itemById, discount]);

  /* ---- Cart operations: identical to the table guest flow. ---- */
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
  const quickQty = (item: MenuItem, key: string | null, qty: number) => {
    if (key) { setLineQty(key, qty); return; }
    addLine({ key: `${item.id}-plain`, itemId: item.id, name: item.name, unitCents: item.effectivePriceCents ?? item.priceCents, qty, modifierIds: [], modifierNames: [], instructions: "", allergenNote: "" });
  };
  const plainKeyFor = (item: MenuItem): string | null => {
    if (item.modifierGroups.length > 0) return null;
    return cart.find((l) => l.itemId === item.id && l.modifierIds.length === 0 && !l.instructions && !l.allergenNote)?.key ?? null;
  };
  const inCartQty = (itemId: number) => cart.filter((l) => l.itemId === itemId).reduce((a, l) => a + l.qty, 0);

  /* ---- Delivery fee: quoted silently by the server as the address or
     cart changes; guests see only the resulting fee, never a provider. ---- */
  useEffect(() => {
    if (mode !== "delivery" || address.trim().length < 4) { setFee(null); return; }
    const seq = ++feeSeq.current;
    const t = setTimeout(async () => {
      const { ok, data } = await api.post({
        action: "quote", address,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
        subtotalCents: cartTotal,
      });
      if (seq === feeSeq.current && ok) setFee(data as unknown as WebFeeQuote);
    }, 500);
    return () => clearTimeout(t);
  }, [mode, address, coords, cartTotal, api]);

  const pickAddress = (p: PickedAddress) => {
    setAddress(p.address); setCoords({ lat: p.lat, lng: p.lng }); setPickedAddr(p);
    localStorage.setItem(`tt_addr_web_${storeKey}`, JSON.stringify(p));
  };
  const typeAddress = (v: string) => {
    setAddress(v); setCoords(null);
    // Typing over a picked address unpicks it (the formatted block gives
    // way to the field) and the stale saved address goes away.
    if (pickedAddr && v !== pickedAddr.address) { setPickedAddr(null); localStorage.removeItem(`tt_addr_web_${storeKey}`); }
  };
  const deliveryFeeCents = mode === "delivery" && fee?.available ? fee.deliveryFeeCents ?? 0 : 0;
  const deliveryBlocked = mode === "delivery" && fee !== null && !fee.available;
  const grandTotal = cartTotal - discount + tax.taxCents + deliveryFeeCents;

  /* ---- Promo code: the server validates (plain yes/no — no detail
     leaks); the applied code re-prices locally as the cart changes and
     is re-validated authoritatively at submit. ---- */
  const applyPromo = async () => {
    const code = promoInput.trim();
    if (!code || promoBusy) return;
    setPromoBusy(true); setPromoError("");
    const { ok, data } = await api.post({ action: "promo", code, subtotalCents: cartTotal });
    setPromoBusy(false);
    const d = data as { valid?: boolean; code?: string; kind?: string; value?: number };
    if (ok && d.valid && d.code) {
      setPromoApplied({ code: d.code, kind: d.kind ?? "pct", value: d.value ?? 0 });
      setPromoInput("");
    } else {
      setPromoError("That code doesn't look right");
    }
  };
  const removePromo = () => { setPromoApplied(null); setPromoError(""); };

  /* ---- Pay-first checkout. The order is created in `awaiting_payment`
     and only reaches the kitchen once the payment succeeds; a declined
     card leaves it parked, and the status panel offers the retry. ---- */
  const adoptPlaced = (o: { id: number; accessKey: string }) => {
    const p = { id: o.id, accessKey: o.accessKey };
    // Payment ends the checkout: walk the history pointer back past
    // the per-step entries CheckoutFlow pushed, so the status panel
    // sits on the menu's entry and browser back from here leaves for
    // the previous page, not into a dead checkout step.
    if (!embed && checkoutStepRef.current > 0) {
      try { window.history.go(-checkoutStepRef.current); } catch { /* history is best-effort */ }
    }
    setPlaced(p);
    localStorage.setItem(`tt_web_order_${storeKey}`, JSON.stringify(p));
    setCart([]); setCheckout(false);
    refreshOrder(p);
  };

  const submitOrder = async (cardToken: string) => {
    if (!name.trim()) { setNameError(true); return; }
    setNameError(false);
    localStorage.setItem(`tt_name_web_${storeKey}`, name.trim());
    if (phone.trim()) localStorage.setItem(`tt_phone_web_${storeKey}`, phone.trim());
    if (!orderKeyRef.current) orderKeyRef.current = `web-${deviceId()}-${Date.now()}`;
    setPaying(true);
    const { ok, status, data } = await api.post({
      action: "order", mode, address, guestName: name.trim(), phone: phone.trim(),
      ...(promoApplied ? { promoCode: promoApplied.code } : {}),
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      idempotencyKey: orderKeyRef.current, cardToken,
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: l.modifierIds, instructions: l.instructions, allergenNote: l.allergenNote })),
    });
    setPaying(false);
    const o = (data as { order?: { id: number; accessKey: string; status: string } }).order;
    if (o) {
      adoptPlaced(o);
      if (ok) notifySuccess("Payment went through. Your order is in.", "web-paid");
      else setPayError((data as { error?: string }).error ?? "That card was declined. Your order is saved — pay when you're ready.");
      return;
    }
    notifyError((data as { error?: string }).error ?? `Order could not be placed (${status})`, "web-order-fail");
  };

  const payOrder = async (cardToken: string) => {
    if (!placed) return;
    setPaying(true); setPayError("");
    const { ok, data } = await api.post({ action: "pay", orderId: placed.id, key: placed.accessKey, cardToken });
    setPaying(false);
    if (!ok) { setPayError((data as { error?: string }).error ?? "That card was declined. Try another card."); return; }
    notifySuccess("Payment went through. Your order is in.", "web-paid");
    refreshOrder(placed);
  };

  const newOrder = () => {
    setPlaced(null); setOrder(null); setPayError(""); orderKeyRef.current = null;
    localStorage.removeItem(`tt_web_order_${storeKey}`);
  };

  if (!view) return (
    <main className={embed ? "w-full min-h-dvh" : "max-w-3xl lg:max-w-[1440px] mx-auto min-h-dvh"} aria-label="Loading">
      <div className="skeleton h-48 w-full !rounded-none" />
      <div className="px-4 mt-5 grid gap-3"><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /></div>
    </main>
  );
  if (view.suspended) return (
    <main className="min-h-dvh bg-[#faf8f5] flex items-center justify-center p-6">
      <div className="text-center max-w-sm">
        <h1 className="font-display text-[26px] leading-tight">{view.restaurant.name}</h1>
        <p className="text-stone-500 mt-2">This restaurant is currently closed. Please check back soon.</p>
      </div>
    </main>
  );
  const r = view.restaurant;
  const brand = r.primaryColor;
  const preset = presetOf(r.themePreset);
  const heroRestaurant = {
    name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor,
    accentColor: r.accentColor, coverUrl: r.coverUrl, reviewUrl: "", tipPresets: [] as number[],
    orderReviewMode: r.orderReviewMode,
  };
  const editingItem = editingLine ? itemById.get(editingLine.itemId) ?? null : null;

  /* One slim status row under the hero replaces the old stacked
     repetitions: the open/closed state (tappable — it expands the
     week's hours, today highlighted) and the address, once, small and
     muted on the right. The site header no longer repeats the address
     and the hero no longer repeats the name block. */
  const os = openState(r.hours ?? {}, r.timezone ?? "America/Regina");
  // Desktop left rail (xl+): the auto-surfaced sections first, then
  // every category — the DoorDash/Square store-page pattern. Below xl
  // the sticky horizontal CategoryRail does this job instead.
  const allItems = view.menu.flatMap((c) => c.items);
  const railSections = [
    { id: "sec-specials", label: "Today's specials", show: allItems.some((i) => i.promo) },
    { id: "sec-chef", label: "Chef's specials", show: allItems.some((i) => i.isChefSpecial === 1) },
    { id: "sec-new", label: "New", show: allItems.some((i) => i.isNew) },
  ].filter((s) => s.show);
  const heroInfo = (
    <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.10)] px-4 py-2.5`}>
      <div className="flex items-center gap-3">
        {os.hasHours ? (
          <button type="button" onClick={() => setHoursOpen((v) => !v)} aria-expanded={hoursOpen} aria-label="Opening hours"
            className="flex items-center gap-2 min-h-11 shrink-0 rounded-lg px-1 -ml-1 transition active:bg-stone-100">
            <span className={`w-2.5 h-2.5 rounded-full ${os.openNow ? "bg-emerald-500" : "bg-amber-500"}`} />
            <span className="text-sm font-medium whitespace-nowrap">{os.openNow ? "Ordering open" : "Closed"}{os.detail ? <span className="font-normal text-stone-500"> · {os.detail}</span> : null}</span>
            <ChevronDown className={`w-4 h-4 text-stone-500 transition-transform duration-200 ${hoursOpen ? "rotate-180" : ""}`} />
          </button>
        ) : (
          <span className="flex items-center gap-2 shrink-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500" />
            <span className="text-sm font-medium">Ordering open</span>
          </span>
        )}
        <span className="ml-auto lg:ml-6 min-w-0 truncate text-xs text-stone-500">{r.address}</span>
      </div>
      {os.hasHours && hoursOpen && (
        <ul className="mt-1 border-t border-stone-100 pt-2 pb-1 grid gap-1 lg:grid-cols-2 lg:gap-x-12">
          {WEEKDAYS.map((d, i) => (
            <li key={d} className={`flex items-baseline justify-between text-[13px] ${i === os.todayIdx ? "font-semibold text-stone-900" : "text-stone-500"}`}>
              <span>{d}{i === os.todayIdx && <span className="ml-1.5 text-[11px] font-semibold uppercase tracking-wide" style={{ color: brand }}>Today</span>}</span>
              <span className="tabular-nums">{fmtTime(r.hours.open!)} – {fmtTime(r.hours.close!)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );

  return (
    <main data-preset={preset.id} style={{ fontFamily: preset.fontBody }}
      className={`${embed ? "w-full" : "max-w-3xl lg:max-w-[1440px] mx-auto"} min-h-dvh bg-[#faf8f5] ${!placed && cart.length > 0 ? (embed ? "pb-28" : "pb-28 lg:pb-16") : "pb-16"}`}>
      {/* Website chrome (skipped in the embed variant — the host site
          already has its own header; the widget is menu + order only). */}
      {!embed && (
        <header className="bg-white border-b border-stone-200">
          <div className="max-w-3xl lg:max-w-[1440px] mx-auto px-4 lg:px-6 py-3 flex items-center gap-3">
            {r.logoUrl
              ? <img src={r.logoUrl} alt="" className="w-9 h-9 rounded-lg object-cover shrink-0" />
              : (
                <span className="w-9 h-9 rounded-lg flex items-center justify-center text-white font-display text-lg shrink-0" style={{ background: brand }} aria-hidden>
                  {r.name.charAt(0)}
                </span>
              )}
            <div className="min-w-0">
              <div className="font-display text-lg leading-tight truncate">{r.name}</div>
            </div>
            <span className="ml-auto shrink-0 text-xs font-medium bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-full px-2.5 py-1">Order online</span>
          </div>
        </header>
      )}

      {checkout && !placed ? (
        <CheckoutFlow brand={brand} mode={mode} restaurantName={r.name} restaurantAddress={r.address}
          cart={cart} cartCount={cartCount} itemById={itemById}
          onQty={setLineQty} onEdit={(line) => setEditingLine(line)} onExit={() => setCheckout(false)}
          subtotal={cartTotal} discount={discount} taxCents={tax.taxCents}
          deliveryFeeCents={deliveryFeeCents} fee={fee} deliveryBlocked={deliveryBlocked}
          grandTotal={grandTotal}
          promoInput={promoInput} onPromoInput={(v) => { setPromoInput(v); setPromoError(""); }}
          promoApplied={promoApplied} promoError={promoError} promoBusy={promoBusy}
          onApplyPromo={() => void applyPromo()} onRemovePromo={removePromo}
          name={name} onName={setName} nameError={nameError} onNameError={setNameError}
          phone={phone} onPhone={setPhone}
          address={address} onTypeAddress={typeAddress} onPickAddress={pickAddress} pickedAddr={pickedAddr}
          biasLat={r.geo?.lat} biasLng={r.geo?.lng} localityHint={r.address?.split(",")[1]?.trim()}
          paying={paying} onPay={(token) => void submitOrder(token)}
          historySync={!embed} onStepChange={(n) => { checkoutStepRef.current = n; }} />
      ) : (
      <>
      <MenuHero restaurant={heroRestaurant} tableLabel="Pickup & delivery" sessionOpen msg="" infoCard={heroInfo} />

      {placed ? (
        <div className="max-w-3xl lg:max-w-4xl mx-auto w-full">
          {order ? (
            <OrderStatusPanel order={order} brand={brand} restaurantAddress={r.address}
              paying={paying} payError={payError} onPay={payOrder} onNewOrder={newOrder} />
          ) : (
            <div className="px-4 mt-6"><div className="skeleton h-40 w-full" /></div>
          )}
        </div>
      ) : (
        /* Wide screens (lg+): the menu stays a readable column and the
           order lives in a sticky panel beside it — the standard
           ordering-site layout. Below lg (and in embeds) it's the
           single column with the cart bar + review sheet. */
        <div className={embed ? "" : "lg:grid lg:grid-cols-[minmax(0,1fr)_360px] xl:grid-cols-[208px_minmax(0,1fr)_380px] lg:gap-6 xl:gap-8 lg:items-stretch"}>
          {!embed && (
            <aside className="hidden xl:block pl-6" aria-label="Menu categories">
              <nav className="sticky top-6 mt-4 grid gap-0.5">
                <span className="text-xs font-semibold uppercase tracking-wide text-stone-400 px-3 pb-2">Menu</span>
                {railSections.map((s) => (
                  <a key={s.id} href={`#${s.id}`}
                    className="flex items-center min-h-11 px-3 rounded-lg text-sm font-medium text-stone-700 transition duration-150 hover:bg-stone-900/5">{s.label}</a>
                ))}
                {view.menu.map((c) => {
                  const active = (activeCat ?? view.menu[0]?.id) === c.id;
                  return (
                    <a key={c.id} href={`#cat-${c.id}`} onClick={() => setActiveCat(c.id)} aria-current={active ? "true" : undefined}
                      className={`flex items-center min-h-11 px-3 rounded-lg text-sm transition duration-150 ${active ? "font-semibold text-white" : "font-medium text-stone-700 hover:bg-stone-900/5"}`}
                      style={active ? { background: brand } : undefined}>{c.name}</a>
                  );
                })}
              </nav>
            </aside>
          )}
          <div className="min-w-0">
            {/* Order type at the TOP, directly under the hero — same
                treatment as the guest screen's main controls. */}
            <div className="px-4 lg:px-6 mt-4">
              <OrderTypeCard mode={mode} onMode={setMode}
                fee={fee} feeCents={deliveryFeeCents} hasAddress={address.trim().length >= 4} />
            </div>

            {view.menu.reduce((a, c) => a + c.items.length, 0) >= MENU_SEARCH_MIN_ITEMS && (
              <MenuSearch scopeParam={tenantSlug ? `s=${tenantSlug}` : ""} onPick={(id) => { const it = itemById.get(id); if (it) setDetail(it); }} />
            )}
            <div className={embed ? "" : "xl:hidden"}><CategoryRail menu={view.menu} activeCat={activeCat} brand={brand} onSelect={setActiveCat} /></div>
            <MenuSections menu={view.menu} canOrder wide
              inCartQty={inCartQty} plainKeyFor={plainKeyFor} onOpen={setDetail}
              onQuickQty={(item, key, qty) => quickQty(item, key, qty)} />
            {view.menu.map((c) => (
              <section key={c.id} id={`cat-${c.id}`} className="px-4 lg:px-6 mt-6 lg:mt-8 scroll-mt-20">
                <h2 className="font-display text-[22px] leading-tight mb-3">{c.name}</h2>
                <div className="grid sm:grid-cols-2 gap-3 lg:gap-4">
                  {c.items.map((item) => (
                    <DishCard key={item.id} item={item} canOrder
                      inCartQty={inCartQty(item.id)} plainLineKey={plainKeyFor(item)}
                      onOpen={setDetail}
                      onQuickQty={(key, qty) => quickQty(item, key, qty)} />
                  ))}
                </div>
              </section>
            ))}
          </div>

          {!embed && (
            <aside className="hidden lg:block pr-4 lg:pr-6" aria-label="Your order">
              <div className="sticky top-6 mt-4">
                <CartPanel cart={cart} cartTotal={cartTotal} name={name} nameError={nameError} brand={brand}
                  checkoutMode
                  onName={(v) => { setName(v); if (v.trim()) setNameError(false); }}
                  onQty={setLineQty}
                  onEdit={(line) => setEditingLine(line)}
                  onSubmit={() => setCheckout(true)}
                  totals={(
                    <div className="grid gap-1 text-[15px] mb-2.5">
                      <div className="flex justify-between"><span className="text-stone-500">Subtotal</span><span className="tabular-nums">{money(cartTotal)}</span></div>
                      <p className="text-xs text-stone-500">Tax, delivery and promo codes are handled at checkout.</p>
                    </div>
                  )}
                  submitLabel="Go to checkout"
                  submitDisabled={false} />
              </div>
            </aside>
          )}
        </div>
      )}
      </>
      )}

      {!placed && !checkout && cart.length > 0 && (
        embed ? (
          <CartBar cartCount={cartCount} cartTotal={cartTotal} brand={brand} subLabel="Tax calculated at checkout" wide
            onReview={() => setCheckout(true)} />
        ) : (
          <div className="lg:hidden">
            <CartBar cartCount={cartCount} cartTotal={cartTotal} brand={brand} subLabel="Tax calculated at checkout" wide
              onReview={() => setCheckout(true)} />
          </div>
        )
      )}

      {(detail || editingItem) && (
        <ItemSheet item={(editingItem ?? detail)!} brand={brand} canOrder
          initial={editingLine}
          onClose={() => { setDetail(null); setEditingLine(null); }}
          onAdd={(line) => { addLine(line); setDetail(null); }}
          onSave={saveLine} />
      )}

      {embed && (
        <p className="text-center text-[11px] text-stone-500 pb-4">Online ordering by TableTap</p>
      )}
          {view.restaurant.assistantEnabled && (
        <AssistantChat restaurantName={view.restaurant.name} brand={brand} scopeParam={tenantSlug ? `s=${tenantSlug}` : ""}
          raised={!placed && (checkout || cart.length > 0)} raisedLg={!placed && !checkout && cart.length > 0 && embed}
          persistKey={`web-${storeKey}`}
          onPick={(id) => { const it = itemById.get(id); if (it) setDetail(it); }} />
      )}
</main>
  );
}
