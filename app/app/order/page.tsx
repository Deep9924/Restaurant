"use client";
import { useCallback, useEffect, useState } from "react";
import { webApi } from "@/lib/client/api";
import type { MenuCategory, WebQuote } from "@/lib/client/types";
import { money } from "@/components/shared/format";
import { cardCls, inputCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import { IconCheck } from "@/components/shared/icons";

type QuoteState = { distanceKm: number; quotes: WebQuote[]; chosen: WebQuote | null };
type PlacedOrder = { id: number; status: string; totalCents: number; delivery?: Record<string, unknown>; accessKey?: string };

export default function WebOrderPage() {
  const [menu, setMenu] = useState<MenuCategory[]>([]);
  const [restaurant, setRestaurant] = useState<{ name: string; primaryColor: string; coverUrl: string; tagline: string } | null>(null);
  const [cart, setCart] = useState<{ itemId: number; qty: number }[]>([]);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [quote, setQuote] = useState<QuoteState | null>(null);
  const [placed, setPlaced] = useState<PlacedOrder | null>(null);
  const [status, setStatus] = useState<string>("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const { data } = await webApi.load();
    if (data) { const d = data as unknown as { menu: MenuCategory[]; restaurant: typeof restaurant }; setMenu(d.menu); setRestaurant(d.restaurant); }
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

  const getQuote = async () => {
    setMsg("");
    const { ok, data } = await webApi.post({ action: "quote", address });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Could not quote that address"); return; }
    setQuote(data as unknown as QuoteState);
  };

  const place = async () => {
    setMsg("");
    const { ok, data } = await webApi.post({
      action: "order", mode, address, guestName: name || "Website guest",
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
            </div>
            <div className="flex bg-stone-200/60 rounded-xl p-1 mt-4">
              <button onClick={() => setMode("pickup")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "pickup" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Pickup</button>
              <button onClick={() => setMode("delivery")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "delivery" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Delivery</button>
            </div>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className={`${inputCls} mt-3`} />
            {mode === "delivery" && (
              <div className="mt-3">
                <div className="flex gap-2">
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Delivery address" className={`${inputCls} flex-1`} />
                  <button onClick={getQuote} className="min-h-11 px-4 border border-stone-300 rounded-xl text-sm font-medium bg-white transition duration-150 hover:border-stone-400 active:scale-[0.97] shrink-0">Get quotes</button>
                </div>
                {quote && (
                  <div className="mt-3 text-sm grid gap-2 animate-rise">
                    <p className="text-stone-500">About {quote.distanceKm} km away. Courier quotes (simulated):</p>
                    {quote.quotes.map((q) => {
                      const chosen = quote.chosen?.provider === q.provider;
                      return (
                        <div key={q.provider} className={`flex justify-between items-center border rounded-xl px-3.5 py-2.5 ${chosen ? "border-emerald-600 bg-emerald-50" : "border-stone-200"}`}>
                          <span className="font-medium inline-flex items-center gap-1.5">{q.label}{chosen && <IconCheck className="w-4 h-4 text-emerald-700" />}</span>
                          <span className="tabular-nums">{q.available ? `${money(q.feeCents)} · ~${q.etaMin} min` : "Not available"}{chosen ? " · chosen" : ""}</span>
                        </div>
                      );
                    })}
                    {!quote.chosen && <p className="text-red-700">No courier covers this address — pickup is still available.</p>}
                  </div>
                )}
              </div>
            )}
            <button disabled={!cart.length || (mode === "delivery" && !quote?.chosen)} onClick={place}
              className="btn-brand w-full mt-4 min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100" style={{ background: brand }}>
              Place order · {money(subtotal)} + tax{mode === "delivery" && quote?.chosen ? ` + ${money(quote.chosen.feeCents)} delivery` : ""}
            </button>
            <p className="text-xs text-stone-400 mt-2.5">Payment is simulated in this phase. The kitchen confirms every order before it is made.</p>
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
