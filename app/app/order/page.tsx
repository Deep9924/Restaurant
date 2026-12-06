"use client";
import { useCallback, useEffect, useState } from "react";
import { money } from "@/app/_ui";

interface Item { id: number; name: string; description: string; priceCents: number; photoUrl: string; is86ed: number }
interface Cat { id: number; name: string; items: Item[] }
interface Quote { provider: string; label: string; feeCents: number; etaMin: number; available: boolean }

export default function WebOrder() {
  const [menu, setMenu] = useState<Cat[]>([]);
  const [restaurant, setRestaurant] = useState<{ name: string; primaryColor: string; coverUrl: string; tagline: string } | null>(null);
  const [cart, setCart] = useState<{ itemId: number; qty: number }[]>([]);
  const [mode, setMode] = useState<"pickup" | "delivery">("pickup");
  const [address, setAddress] = useState("");
  const [name, setName] = useState("");
  const [quote, setQuote] = useState<{ distanceKm: number; quotes: Quote[]; chosen: Quote | null } | null>(null);
  const [placed, setPlaced] = useState<{ id: number; status: string; totalCents: number; delivery?: Record<string, unknown> } | null>(null);
  const [status, setStatus] = useState<string>("");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/web");
    const data = await res.json().catch(() => null);
    if (data) { setMenu(data.menu); setRestaurant(data.restaurant); }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!placed) return;
    const id = setInterval(async () => {
      const res = await fetch(`/api/web?orderId=${placed.id}`);
      const data = await res.json().catch(() => null);
      if (data?.order) {
        const d = data.order.delivery as { courierStatus?: string; trackingToken?: string };
        setStatus(`${data.order.status}${d?.courierStatus ? ` · courier: ${d.courierStatus}` : ""}${d?.trackingToken ? ` · tracking ${d.trackingToken}` : ""}`);
      }
    }, 4000);
    return () => clearInterval(id);
  }, [placed]);

  const flat = menu.flatMap((c) => c.items);
  const subtotal = cart.reduce((a, l) => a + (flat.find((i) => i.id === l.itemId)?.priceCents ?? 0) * l.qty, 0);

  const getQuote = async () => {
    setMsg("");
    const res = await fetch("/api/web", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "quote", address }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "Could not quote that address"); return; }
    setQuote(data);
  };

  const place = async () => {
    setMsg("");
    const res = await fetch("/api/web", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({
      action: "order", mode, address, guestName: name || "Website guest",
      idempotencyKey: `web-${Date.now()}`, cardToken: "ok",
      items: cart.map((l) => ({ itemId: l.itemId, qty: l.qty, modifierIds: [] })),
    }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setMsg(data.error ?? "Order could not be placed"); return; }
    setPlaced(data.order); setStatus(data.order.status);
  };

  if (!restaurant) return <main className="p-6 text-stone-500">Loading…</main>;
  const brand = restaurant.primaryColor;

  return (
    <main className="max-w-3xl mx-auto pb-16">
      <header>
        {restaurant.coverUrl && <img src={restaurant.coverUrl} alt="" className="w-full h-40 object-cover" />}
        <div className="px-4 pt-3">
          <h1 className="font-display text-3xl" style={{ color: brand }}>{restaurant.name}</h1>
          <p className="text-sm text-stone-500">{restaurant.tagline} · Order from our website</p>
        </div>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2">{msg}</p>}

      {!placed && (
        <>
          <div className="grid gap-4 px-4 mt-4">
            {menu.map((c) => (
              <section key={c.id}>
                <h2 className="font-display text-xl mb-2">{c.name}</h2>
                <div className="grid sm:grid-cols-2 gap-3">
                  {c.items.map((i) => (
                    <div key={i.id} className="flex gap-3 bg-white border border-stone-200 rounded-2xl p-3 shadow-sm">
                      {i.photoUrl && <img src={i.photoUrl} alt={i.name} className="w-20 h-20 rounded-xl object-cover shrink-0" />}
                      <div className="flex-1 min-w-0">
                        <div className="flex justify-between gap-2"><span className="font-medium">{i.name}</span><span>{money(i.priceCents)}</span></div>
                        <p className="text-sm text-stone-500 line-clamp-2">{i.description}</p>
                        <button disabled={i.is86ed === 1} onClick={() => setCart((prev) => { const ex = prev.find((l) => l.itemId === i.id); return ex ? prev.map((l) => l.itemId === i.id ? { ...l, qty: l.qty + 1 } : l) : [...prev, { itemId: i.id, qty: 1 }]; })}
                          className="mt-1.5 px-3 py-1 rounded-lg text-white text-sm disabled:opacity-40" style={{ background: brand }}>{i.is86ed === 1 ? "Sold out" : "Add"}</button>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </div>

          <section className="mx-4 mt-5 bg-white border border-stone-200 rounded-2xl p-4">
            <h2 className="font-medium mb-2">Your order</h2>
            {cart.length === 0 && <p className="text-sm text-stone-500">Nothing added yet.</p>}
            <div className="grid gap-1 text-sm">
              {cart.map((l) => { const i = flat.find((x) => x.id === l.itemId); return (
                <div key={l.itemId} className="flex justify-between"><span>{l.qty} × {i?.name}</span><span>{money((i?.priceCents ?? 0) * l.qty)}</span></div> ); })}
            </div>
            <div className="flex gap-2 mt-3">
              <button onClick={() => setMode("pickup")} className={`px-3 py-1.5 rounded-lg border text-sm ${mode === "pickup" ? "bg-stone-900 text-white" : "border-stone-200"}`}>Pickup</button>
              <button onClick={() => setMode("delivery")} className={`px-3 py-1.5 rounded-lg border text-sm ${mode === "delivery" ? "bg-stone-900 text-white" : "border-stone-200"}`}>Delivery</button>
            </div>
            <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm mt-3" />
            {mode === "delivery" && (
              <div className="mt-3">
                <div className="flex gap-2">
                  <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Delivery address" className="flex-1 border border-stone-300 rounded-lg px-3 py-2 text-sm" />
                  <button onClick={getQuote} className="px-3 py-2 border border-stone-300 rounded-lg text-sm">Get quotes</button>
                </div>
                {quote && (
                  <div className="mt-2 text-sm grid gap-1">
                    <p className="text-stone-500">About {quote.distanceKm} km away. Courier quotes (simulated):</p>
                    {quote.quotes.map((q) => (
                      <div key={q.provider} className={`flex justify-between border rounded-lg px-3 py-1.5 ${quote.chosen?.provider === q.provider ? "border-emerald-600 bg-emerald-50" : "border-stone-200"}`}>
                        <span>{q.label}</span>
                        <span>{q.available ? `${money(q.feeCents)} · ~${q.etaMin} min` : "Not available"}{quote.chosen?.provider === q.provider ? " · chosen" : ""}</span>
                      </div>
                    ))}
                    {!quote.chosen && <p className="text-red-700">No courier covers this address — pickup is still available.</p>}
                  </div>
                )}
              </div>
            )}
            <button disabled={!cart.length || (mode === "delivery" && !quote?.chosen)} onClick={place}
              className="w-full mt-4 py-3 rounded-xl text-white font-medium disabled:opacity-40" style={{ background: brand }}>
              Place order · {money(subtotal)} + tax{mode === "delivery" && quote?.chosen ? ` + ${money(quote.chosen.feeCents)} delivery` : ""}
            </button>
            <p className="text-xs text-stone-400 mt-2">Payment is simulated in this phase. The kitchen confirms every order before it is made.</p>
          </section>
        </>
      )}

      {placed && (
        <section className="mx-4 mt-5 bg-white border border-stone-200 rounded-2xl p-4">
          <h2 className="font-display text-xl mb-1">Order #{placed.id} placed</h2>
          <p className="text-sm text-stone-600">Total charged (simulated): {money(placed.totalCents)}</p>
          <p className="text-sm mt-2">Status: <span className="font-medium">{status || placed.status}</span></p>
          <p className="text-xs text-stone-400 mt-2">This page updates on its own as the kitchen works through your order.</p>
        </section>
      )}
    </main>
  );
}
