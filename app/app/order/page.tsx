"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { webApi } from "@/lib/client/api";
import type { MenuCategory, WebFeeQuote } from "@/lib/client/types";
import { money } from "@/components/shared/format";
import { cardCls, inputCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import { AddressAutocomplete, type PickedAddress } from "@/components/shared/AddressAutocomplete";
import { IconCheck } from "@/components/shared/icons";

type PlacedOrder = { id: number; status: string; totalCents: number; delivery?: { courierStatus?: string; etaMin?: number }; accessKey?: string };
type RestaurantInfo = { name: string; primaryColor: string; coverUrl: string; tagline: string; address?: string; orderReviewMode?: string; geo?: { lat: number; lng: number } | null };

export default function WebOrderPage() {
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [restaurant, setRestaurant] = useState<RestaurantInfo | null>(null);
  const [cart, setCart] = useState<{ itemId: number; qty: number }[]>([]);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  const [address, setAddress] = useState("");
  const [coords, setCoords] = useState<{ lat: number; lng: number } | null>(null);
  const [name, setName] = useState("");
  const [fee, setFee] = useState<WebFeeQuote | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [status, setStatus] = useState<string>("");
  const [msg, setMsg] = useState("");
  const feeSeq = useRef(0);

  const load = useCallback(async () => {
    const { data } = await webApi.load();
    if (data) { const d = data as unknown as { menu: MenuCategory[]; restaurant: RestaurantInfo }; setMenu(d.menu); setRestaurant(d.restaurant); }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!placed) return;
    const id = setInterval(async () => {
      const { data } = await webApi.orderStatus(placed.id, placed.accessKey ?? "");
      const order = (data as { order?: { status: string; delivery?: { courierStatus?: string; trackingToken?: string } } }).order;
      if (order) {
        const d = order.delivery;
        setStatus(`${order.status}${d?.courierStatus ? ` · courier: ${d.courierStatus}` : ""}${d?.trackingToken ? ` · tracking ${d.trackingToken}` : ""}`);
      }
    }, 4000);
    return () => clearInterval(id);
  }, [placed]);

  const flat = menu.flatMap((c) => c.items);
  const subtotal = cart.reduce((a, l) => a + (flat.find((i) => i.id === l.itemId)?.priceCents ?? 0) * l.qty, 0);

  // The courier is chosen on the server, automatically — the guest only
  // ever sees the resulting delivery fee and ETA, never a provider or a
  // quotes table. The fee is re-checked silently as the address or cart
  // changes; the server recomputes it for real at checkout.
  useEffect(() => {
    if (mode !== "delivery" || address.trim().length < 4) { setFee(null); return; }
    const seq = ++feeSeq.current;
    const t = setTimeout(async () => {
      const { ok, data } = await webApi.post({
        action: "quote", address,
        ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
        subtotalCents: subtotal,
      });
      if (seq === feeSeq.current && ok) setFee(data as unknown as WebFeeQuote);
    }, 500);
    return () => clearTimeout(t);
  }, [mode, address, coords, subtotal]);

  const pickAddress = (p: PickedAddress) => {
    setAddress(p.address);
    setCoords({ lat: p.lat, lng: p.lng });
  };

  const deliveryFeeCents = mode === "delivery" && fee?.available ? fee.deliveryFeeCents ?? 0 : 0;
  const deliveryBlocked = mode === "delivery" && fee !== null && !fee.available;

  const place = async () => {
    setMsg("");
    const { ok, data } = await webApi.post({
      action: "order", mode, address, guestName: name || "Website guest",
      ...(coords ? { lat: coords.lat, lng: coords.lng } : {}),
      idempotencyKey: `web-${Date.now()}`, cardToken: "ok",
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: [] })),
    });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Order could not be placed"); return; }
    const order = (data as { order: PlacedOrder }).order;
    setPlaced(order); setStatus(order.status);
  };

  if (!restaurant) return (
    <main className="max-w-3xl mx-auto min-h-screen" aria-label="Loading">
      <div className="skeleton h-48 w-full !rounded-none" />
      <div className="px-4 mt-5 grid gap-3"><div className="skeleton h-28 w-full" /><div className="skeleton h-28 w-full" /></div>
    </main>
  );
  const brand = restaurant.primaryColor;

  return (
    <main className="max-w-3xl mx-auto pb-16 bg-[#faf8f5] min-h-screen">
      <header className="relative">
        {restaurant.coverUrl
          ? <img src={restaurant.coverUrl} alt="" className="w-full h-48 object-cover" />
          : <div className="w-full h-48" style={{ background: brand }} />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-5 max-w-3xl">
          <h1 className="font-display text-4xl leading-tight text-white">{restaurant.name}</h1>
          <p className="text-sm text-white/85 mt-1">{restaurant.tagline} · Order from our website</p>
        </div>
      </header>
      {msg && <p className="mx-4 mt-4 text-sm bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}

      {!placed && (
        <>
          <div className="grid gap-7 px-4 mt-6">
            {menu.map((c) => (
              <section key={c.id}>
                <h2 className="font-display text-[22px] leading-tight mb-3">{c.name}</h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {c.items.map((i) => {
                    const inCart = cart.find((l) => l.itemId === i.id)?.qty ?? 0;
                    const soldOut = i.is86ed === 1;
                    return (
                      <div key={i.id} className={`${cardCls} flex gap-3.5 p-3`}>
                        {i.photoUrl && (
                          <span className="relative shrink-0">
                            <img src={i.photoUrl} alt={i.name} loading="lazy" className={`w-24 h-24 rounded-xl object-cover ${soldOut ? "grayscale" : ""}`} />
                            {soldOut && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
                          </span>
                        )}
                        <div className="flex-1 min-w-0 py-0.5 flex flex-col">
                          <div className="flex justify-between items-baseline gap-2"><span className="font-semibold text-[15px] leading-snug">{i.name}</span><span className="font-semibold tabular-nums shrink-0">{money(i.priceCents)}</span></div>
                          <p className="text-sm text-stone-500 leading-snug line-clamp-2 mt-0.5">{i.description}</p>
                          <button disabled={soldOut} onClick={() => setCart((prev) => { const ex = prev.find((l) => l.itemId === i.id); return ex ? prev.map((l) => l.itemId === i.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { itemId: i.id, qty: 1 }]; })}
                            className="btn-brand mt-auto self-start min-h-10 px-4 rounded-lg text-white text-sm font-medium transition duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100" style={{ background: brand }}>
                            {soldOut ? "Sold out" : inCart > 0 ? `Add · ${inCart} in order` : "Add"}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))}
          </div>

          <section className={`${cardCls} mx-4 mt-7 p-5`}>
            <h2 className="font-display text-xl mb-3">Your order</h2>
            {cart.length === 0 && <p className="text-sm text-stone-500">Nothing added yet — tap Add on anything that looks good.</p>}
            <div className="grid gap-1 text-[15px]">
              {cart.map((l) => { const i = flat.find((x) => x.id === l.itemId); return (
                <div key={l.itemId} className="flex items-center gap-2.5 py-1.5 border-b border-stone-100 last:border-0">
                  <span className="flex-1 min-w-0 truncate">{i?.name}</span>
                  <QtyStepper small qty={l.qty} onQty={(q) => setCart((prev) => q <= 0 ? prev.filter((x) => x.itemId !== l.itemId) : prev.map((x) => x.itemId === l.itemId ? { ...x, qty: q } : x))} />
                  <span className="w-[70px] text-right tabular-nums font-medium">{money((i?.priceCents ?? 0) * l.qty)}</span>
                </div> ); })}
              {cart.length > 0 && <div className="flex justify-between border-t border-stone-100 mt-1 pt-2 font-semibold"><span>Subtotal</span><span className="tabular-nums">{money(subtotal)}</span></div>}
              {mode === "delivery" && cart.length > 0 && fee?.available && (
                <div className="flex justify-between pt-1 text-stone-600">
                  <span>Delivery{fee.etaMin ? ` · about ${fee.etaMin} min` : ""}</span>
                  <span className="tabular-nums font-medium">{deliveryFeeCents === 0 ? "Free" : money(deliveryFeeCents)}</span>
                </div>
              )}
            </div>
            <div className="flex bg-stone-200/60 rounded-xl p-1 mt-4">
              <button onClick={() => setMode("pickup")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "pickup" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Pickup</button>
              <button onClick={() => setMode("delivery")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "delivery" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Delivery</button>
            </div>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={`${inputCls} mt-3`} />
            {mode === "delivery" && (
              <div className="mt-3">
                <AddressAutocomplete
                  value={address}
                  onChange={(v) => { setAddress(v); setCoords(null); }}
                  onPick={pickAddress}
                  biasLat={restaurant.geo?.lat} biasLng={restaurant.geo?.lng}
                  localityHint={restaurant.address?.split(",")[1]?.trim()}
                  placeholder="Delivery address — start typing"
                />
                {deliveryBlocked && <p className="text-sm text-red-700 mt-2">Delivery isn&rsquo;t available to that address — pickup is still available.</p>}
                {fee?.available && fee.distanceKm > 0 && <p className="text-xs text-stone-400 mt-1.5">About {fee.distanceKm} km away. We arrange the courier for you.</p>}
              </div>
            )}
            <button disabled={!cart.length || (mode === "delivery" && (!fee?.available || deliveryBlocked))} onClick={place}
              className="btn-brand w-full mt-4 min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100" style={{ background: brand }}>
              Place order · {money(subtotal + deliveryFeeCents)} + tax
            </button>
            <p className="text-xs text-stone-400 mt-2.5">Payment is simulated in this phase. {restaurant.orderReviewMode === "manual" ? "The restaurant reviews each order before it is made." : "Your order goes straight to the kitchen."}</p>
          </section>
        </>
      )}

      {placed && (
        <section className={`${cardCls} mx-4 mt-6 p-6 text-center animate-rise`}>
          <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3"><IconCheck className="w-7 h-7" /></div>
          <h2 className="font-display text-2xl mb-1">Order #{placed.id} placed</h2>
          <p className="text-sm text-stone-600">Total charged (simulated): <span className="font-semibold tabular-nums">{money(placed.totalCents)}</span></p>
          <p className="inline-flex items-center gap-2 text-sm mt-3 bg-[#f3efe9] rounded-full px-3.5 py-1.5"><span className="w-2 h-2 rounded-full bg-emerald-500" /><span className="font-medium">{status || placed.status}</span></p>
          <p className="text-xs text-stone-400 mt-3">This page updates on its own as the kitchen works through your order.</p>
        </section>
      )}
    </main>
  );
}
