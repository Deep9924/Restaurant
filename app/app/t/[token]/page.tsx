"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { money, deviceId, cardCls, inputCls, btnOutline, notifySuccess } from "@/app/_ui";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { Bell, Check, Minus, Plus, Receipt, X } from "lucide-react";

interface ModOpt { id: number; name: string; priceDeltaCents: number }
interface ModGroup { id: number; name: string; required: number; maxPicks: number; options: ModOpt[] }
interface Item { id: number; name: string; description: string; priceCents: number; photoUrl: string; allergens: string[]; tags: string[]; spiceLevel: number; is86ed: number; modifierGroups: ModGroup[] }
interface Cat { id: number; name: string; items: Item[] }
interface CartLine { key: string; itemId: number; name: string; unitCents: number; qty: number; modifierIds: number[]; modifierNames: string[]; instructions: string; allergenNote: string }
interface State {
  restaurant: { name: string; tagline: string; address: string; primaryColor: string; accentColor: string; coverUrl: string; reviewUrl: string; tipPresets: number[] };
  tableLabel: string; menu: Cat[]; splitAllowed: boolean;
  session: { id: number; status: string; openedAt: number } | null;
  myOrders?: { id: number; status: string; createdAt: number; totalCents: number }[];
  tableOrders?: { id: number; guestName: string; status: string; createdAt: number; items: { id: number; menuItemId: number | null; nameSnapshot: string; qty: number; priceSnapshotCents: number; status: string; modifiers: { name: string }[] }[] }[];
  bill?: { subtotalCents: number; taxCents: number; totalCents: number; paidCents: number; dueCents: number; perGuest: Record<string, { subtotalCents: number; taxCents: number }>; shares: { id: number; label: string; amountCents: number; status: string }[] };
  openCalls?: number;
}

const NOTE_CHIPS = ["No onion", "Extra spicy", "Less salt", "Allergy — see note"];
const ORDER_STEPS = ["Placed", "Confirmed", "In the kitchen", "Served"];

export default function GuestPage() {
  const params = useParams<{ token: string }>();
  const token = params.token;
  const [state, setState] = useState<State | null>(null);
  const [err, setErr] = useState("");
  const [name, setName] = useState("");
  const [cart, setCart] = useState<CartLine[]>([]);
  const [detail, setDetail] = useState<Item | null>(null);
  const [view, setView] = useState<"menu" | "orders" | "bill" | "done">("menu");
  const [msg, setMsg] = useState("");
  const [reward, setReward] = useState<{ code: string; points: number } | null>(null);
  const [activeCat, setActiveCat] = useState<number | null>(null);
  const devRef = useRef("");

  const load = useCallback(async () => {
    const dev = deviceId(); devRef.current = dev;
    const res = await fetch(`/api/guest/${token}?deviceId=${dev}`);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(data.error ?? "Could not load this table"); return; }
    setState(data);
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
    const res = await fetch(`/api/guest/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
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
    if (!ok) { setMsg(data.error ?? "Order could not be sent"); return; }
    setCart([]); setMsg(""); notifySuccess("Order sent — waiting for staff to confirm it.", "order-placed"); setView("orders"); load();
  };

  const callWaiter = async (reason: string) => {
    const { ok, data } = await post({ action: "call", reason });
    setMsg(ok ? "Staff have been called." : (data.error ?? "Could not call staff"));
    load();
  };

  return (
    <main className={`max-w-md mx-auto min-h-screen bg-[#faf8f5] ${view === "menu" && cart.length > 0 ? "pb-48" : "pb-16"}`}>
      <header className="relative">
        {r.coverUrl
          ? <img src={r.coverUrl} alt="" className="w-full h-52 object-cover" />
          : <div className="w-full h-52" style={{ background: brand }} />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-5 pb-9">
          <h1 className="font-display text-4xl leading-tight text-white">{r.name}</h1>
          <p className="text-sm text-white/85 mt-1">{r.tagline}</p>
        </div>
      </header>

      <div className="px-4 -mt-5 relative z-10">
        <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.10)] px-4 py-3.5 flex items-center gap-3`}>
          <div className="min-w-0">
            <div className="font-display text-lg leading-tight">{state.tableLabel}</div>
            <div className="text-xs text-stone-500 truncate">{r.address}</div>
          </div>
          <div className="ml-auto flex items-center gap-2 shrink-0">
            <span className={`w-2.5 h-2.5 rounded-full ${sessionOpen ? "bg-emerald-500" : "bg-amber-500"}`} />
            <span className="text-sm font-medium">{sessionOpen ? "Ordering open" : "Menu only"}</span>
          </div>
        </div>
        {!sessionOpen && <p className="mt-3 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5">You can browse the menu. Ask staff to start your table when you are ready to order.</p>}
        {msg && <p className="mt-3 text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3.5 py-2.5 flex items-start gap-2 animate-rise"><Check className="w-4 h-4 mt-0.5" /><span>{msg}</span></p>}
      </div>

      <div className="flex items-center gap-2 px-4 mt-4">
        <nav className="flex flex-1 bg-stone-200/60 rounded-xl p-1" aria-label="Views">
          {(["menu", "orders", "bill"] as const).map((v) => (
            <button key={v} onClick={() => setView(v)} className={`flex-1 min-h-10 px-2 rounded-lg text-sm transition duration-150 active:scale-[0.97] ${view === v ? "bg-white shadow-sm font-semibold text-stone-900" : "text-stone-600 font-medium"}`}>
              {v === "menu" ? "Menu" : v === "orders" ? "Table orders" : "Bill & pay"}
            </button>
          ))}
        </nav>
        <button onClick={() => callWaiter("Help")} className={`${btnOutline} !min-h-[44px] px-3`} aria-label="Call staff">
          <Bell className="w-5 h-5" /><span className="hidden min-[400px]:inline">Call staff</span>
        </button>
      </div>

      {view === "menu" && (
        <>
          <div className="px-4 mt-4">
            <label className="block text-sm font-medium text-stone-700 mb-1.5" htmlFor="guest-name">Your name <span className="font-normal text-stone-400">(shown on your orders)</span></label>
            <input id="guest-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex" className={inputCls} />
          </div>
          <div className="sticky top-0 z-30 bg-[#faf8f5]/95 backdrop-blur px-4 py-2.5 mt-3 flex gap-2 overflow-x-auto no-scrollbar border-b border-stone-200/70">
            {state.menu.map((c) => {
              const active = (activeCat ?? state.menu[0]?.id) === c.id;
              return (
                <a key={c.id} href={`#cat-${c.id}`} onClick={() => setActiveCat(c.id)}
                  className={`whitespace-nowrap px-3.5 py-2 rounded-full text-sm font-medium transition duration-150 ${active ? "text-white" : "bg-white border border-stone-200 text-stone-700"}`}
                  style={active ? { background: brand } : undefined}>{c.name}</a>
              );
            })}
          </div>
          {state.menu.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="px-4 mt-6 scroll-mt-20">
              <h2 className="font-display text-[22px] leading-tight mb-3">{c.name}</h2>
              <div className="grid gap-3">
                {c.items.map((item) => {
                  const soldOut = item.is86ed === 1;
                  return (
                    <button key={item.id} onClick={() => sessionOpen && !soldOut && setDetail(item)}
                      className={`${cardCls} flex gap-3.5 p-3 text-left w-full transition duration-150 ${sessionOpen && !soldOut ? "active:bg-stone-50" : "cursor-default"}`}>
                      {item.photoUrl && (
                        <span className="relative shrink-0">
                          <img src={item.photoUrl} alt={item.name} loading="lazy" className={`w-[104px] h-[104px] rounded-xl object-cover ${soldOut ? "grayscale" : ""}`} />
                          {soldOut && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
                        </span>
                      )}
                      <span className="flex-1 min-w-0 py-0.5">
                        <span className="flex justify-between items-baseline gap-3">
                          <span className="font-semibold text-[15px] leading-snug">{item.name}</span>
                          <span className="font-semibold tabular-nums shrink-0">{money(item.priceCents)}</span>
                        </span>
                        <span className="block text-sm text-stone-500 mt-1 leading-snug line-clamp-2">{item.description}</span>
                        {(item.tags.length > 0 || item.spiceLevel > 0) && (
                          <span className="flex flex-wrap gap-1.5 mt-2">
                            {item.tags.map((t) => <span key={t} className="text-[11px] font-medium bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full capitalize">{t}</span>)}
                            {item.spiceLevel > 0 && <span className="text-[11px] font-medium bg-red-50 text-red-700 px-2 py-0.5 rounded-full">{item.spiceLevel > 1 ? "Extra spicy" : "Spicy"}</span>}
                          </span>
                        )}
                        {item.allergens.length > 0 && <span className="block text-xs text-stone-400 mt-1.5">Contains: {item.allergens.join(", ")}</span>}
                      </span>
                    </button>
                  );
                })}
              </div>
            </section>
          ))}
        </>
      )}

      {view === "orders" && (
        <section className="px-4 mt-5 grid gap-4">
          {(state.tableOrders ?? []).length === 0 && (
            <div className={`${cardCls} p-6 text-center`}>
              <div className="mx-auto w-12 h-12 rounded-full bg-[#f3efe9] text-stone-400 flex items-center justify-center mb-3"><Receipt className="w-6 h-6" /></div>
              <p className="font-medium">No orders yet</p>
              <p className="text-sm text-stone-500 mt-1">When anyone at this table orders, it will show up here with live status.</p>
            </div>
          )}
          {(state.tableOrders ?? []).map((o) => {
            const current = o.status === "pending" ? 0 : o.status === "in_kitchen" ? 2 : 3;
            const total = o.items.reduce((a, i) => a + i.priceSnapshotCents * i.qty, 0);
            return (
              <div key={o.id} className={`${cardCls} p-4`}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-semibold">{o.guestName}</span>
                  <span className="text-xs text-stone-400">{new Date(o.createdAt).toLocaleTimeString("en-CA", { hour: "numeric", minute: "2-digit" })}</span>
                </div>
                <div className="flex items-start mt-4 mb-1" aria-label={`Status: ${ORDER_STEPS[current]}`}>
                  {ORDER_STEPS.map((s, idx) => {
                    const done = idx < current || o.status === "served" || o.status === "completed";
                    const isCurrent = idx === current && !done;
                    return (
                      <div key={s} className={`flex items-start ${idx < ORDER_STEPS.length - 1 ? "flex-1" : ""}`}>
                        <div className="flex flex-col items-center w-8 shrink-0">
                          <span className={`w-6 h-6 rounded-full flex items-center justify-center border-2 ${done ? "text-white border-transparent" : isCurrent ? "bg-white" : "bg-white border-stone-200 text-transparent"}`}
                            style={done ? { background: brand } : isCurrent ? { borderColor: brand } : undefined}>
                            {done ? <Check className="w-3.5 h-3.5" /> : isCurrent ? <span className="w-2 h-2 rounded-full" style={{ background: brand }} /> : null}
                          </span>
                          <span className={`text-[10px] leading-tight text-center mt-1 ${done || isCurrent ? "font-semibold text-stone-800" : "text-stone-400"}`}>{s}</span>
                        </div>
                        {idx < ORDER_STEPS.length - 1 && <span className={`flex-1 h-0.5 mt-3 rounded ${idx < current || o.status === "served" || o.status === "completed" ? "" : "bg-stone-200"}`} style={idx < current || o.status === "served" || o.status === "completed" ? { background: brand } : undefined} />}
                      </div>
                    );
                  })}
                </div>
                <ul className="mt-3 grid gap-2.5">
                  {o.items.map((i) => {
                    const photo = i.menuItemId ? photoById.get(i.menuItemId) : undefined;
                    return (
                      <li key={i.id} className="flex items-center gap-3">
                        {photo
                          ? <img src={photo} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover shrink-0" />
                          : <span className="w-11 h-11 rounded-lg bg-[#f3efe9] text-stone-300 flex items-center justify-center shrink-0"><Receipt className="w-5 h-5" /></span>}
                        <span className="flex-1 min-w-0">
                          <span className="block text-sm font-medium leading-snug">{i.qty} × {i.nameSnapshot}</span>
                          {i.modifiers.length > 0 && <span className="block text-xs text-stone-400 truncate">{i.modifiers.map((m) => m.name).join(", ")}</span>}
                        </span>
                        <span className="text-sm tabular-nums text-stone-600">{money(i.priceSnapshotCents * i.qty)}</span>
                      </li>
                    );
                  })}
                </ul>
                <div className="flex justify-between border-t border-stone-100 mt-3 pt-2.5 text-sm">
                  <span className="text-stone-500">Order total</span><span className="font-semibold tabular-nums">{money(total)}</span>
                </div>
              </div>
            );
          })}
          <div>
            <p className="text-sm font-medium text-stone-700 mb-2">Need something?</p>
            <div className="flex flex-wrap gap-2">
              {["Water", "Bill", "Help", "Other"].map((reason) => (
                <button key={reason} onClick={() => callWaiter(reason)} className={`${btnOutline} flex-1 !min-h-11 px-2 whitespace-nowrap`}>Call: {reason}</button>
              ))}
            </div>
          </div>
        </section>
      )}

      {view === "bill" && state.bill && (
        <BillView state={state} post={post} onPaid={() => { setView("done"); load(); }} reload={load} />
      )}
      {view === "done" && (
        <section className="px-4 mt-5">
          <div className={`${cardCls} p-6 text-center`}>
            <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3"><Check className="w-7 h-7" /></div>
            <h2 className="font-display text-2xl mb-1">Thank you</h2>
            <p className="text-sm text-stone-500">Your bill is settled. A copy of your receipt can be emailed from the pay screen.</p>
            {r.reviewUrl && <a href={r.reviewUrl} target="_blank" rel="noreferrer" className="btn-brand inline-flex items-center justify-center min-h-11 px-5 mt-4 rounded-xl text-white text-sm font-medium transition duration-150 active:scale-[0.98]" style={{ background: brand }}>Leave a review</a>}
          </div>
          <div className={`${cardCls} p-5 mt-4 text-left`}>
            <OptIn post={post} reward={reward} setReward={setReward} />
          </div>
        </section>
      )}

      {view === "menu" && cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40 animate-rise">
          <div className="max-w-md mx-auto px-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
            <div className="bg-stone-900 text-white rounded-2xl p-4 shadow-[0_-4px_24px_rgba(28,25,23,0.25)]">
              <div className="flex items-baseline justify-between mb-1">
                <span className="font-semibold">Your order</span>
                <span className="text-sm text-stone-400">{cartCount} item{cartCount === 1 ? "" : "s"}</span>
              </div>
              <div className="max-h-36 overflow-y-auto">
                {cart.map((l) => (
                  <div key={l.key} className="flex items-center gap-2 py-1.5 text-sm">
                    <span className="flex-1 min-w-0 truncate">{l.qty} × {l.name}{l.modifierNames.length ? <span className="text-stone-400"> ({l.modifierNames.join(", ")})</span> : ""}</span>
                    <span className="tabular-nums">{money(l.unitCents * l.qty)}</span>
                    <button className="w-8 h-8 -mr-1 flex items-center justify-center text-stone-400 transition active:scale-90" onClick={() => setCart(cart.filter((x) => x.key !== l.key))} aria-label={`Remove ${l.name}`}><X className="w-4 h-4" /></button>
                  </div>
                ))}
              </div>
              <div className="flex justify-between border-t border-white/15 mt-1.5 pt-2.5 text-sm">
                <span className="text-stone-300">Total</span><span className="font-semibold tabular-nums">{money(cartTotal)}</span>
              </div>
              <button disabled={!sessionOpen} onClick={submitOrder} className="btn-brand w-full min-h-12 mt-3 rounded-xl font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100" style={{ background: brand }}>
                Send order · {money(cartTotal)}
              </button>
              {!sessionOpen && <p className="text-xs text-stone-400 text-center mt-2">Ordering opens when staff start your table.</p>}
            </div>
          </div>
        </div>
      )}

      {detail && (
        <ItemSheet item={detail} brand={brand} onClose={() => setDetail(null)}
          onAdd={(line) => { setCart([...cart, line]); setDetail(null); }} />
      )}
    </main>
  );
}

function ItemSheet({ item, brand, onClose, onAdd }: { item: Item; brand: string; onClose: () => void; onAdd: (l: CartLine) => void }) {
  const [qty, setQty] = useState(1);
  const [sel, setSel] = useState<Record<number, number[]>>({});
  const [chips, setChips] = useState<string[]>([]);
  const [notes, setNotes] = useState("");
  const [allergen, setAllergen] = useState("");
  const toggle = (g: ModGroup, opt: ModOpt) => {
    const cur = sel[g.id] ?? [];
    if (cur.includes(opt.id)) setSel({ ...sel, [g.id]: cur.filter((x) => x !== opt.id) });
    else if (g.maxPicks <= 1) setSel({ ...sel, [g.id]: [opt.id] });
    else if (cur.length < g.maxPicks) setSel({ ...sel, [g.id]: [...cur, opt.id] });
  };
  const chosen = item.modifierGroups.flatMap((g) => g.options.filter((o) => (sel[g.id] ?? []).includes(o.id)));
  const unit = item.priceCents + chosen.reduce((a, o) => a + o.priceDeltaCents, 0);
  const missingRequired = item.modifierGroups.some((g) => g.required === 1 && !(sel[g.id]?.length));
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] w-full max-w-md gap-0 overflow-hidden rounded-t-3xl p-0">
        <SheetTitle className="sr-only">{item.name}</SheetTitle>
        <SheetDescription className="sr-only">{item.description}</SheetDescription>
        <div className="flex-1 min-h-0 overflow-y-auto">
          <div className="relative">
            {item.photoUrl && <img src={item.photoUrl} alt={item.name} className="w-full h-56 object-cover" />}
            <span className="absolute top-3 left-1/2 -translate-x-1/2 w-10 h-1.5 rounded-full bg-white/70" aria-hidden="true" />
          </div>
          <div className="p-5">
            <div className="flex justify-between items-baseline gap-3"><h3 className="font-display text-[26px] leading-tight">{item.name}</h3><span className="font-semibold tabular-nums text-lg">{money(item.priceCents)}</span></div>
            <p className="text-[15px] text-stone-500 mt-1.5 leading-relaxed">{item.description}</p>
            {item.allergens.length > 0 && <p className="text-xs text-stone-400 mt-2">Contains: {item.allergens.join(", ")}</p>}
            {item.modifierGroups.map((g) => (
              <div key={g.id} className="mt-6">
                <div className="flex items-baseline justify-between">
                  <div className="font-semibold text-[15px]">{g.name}</div>
                  <div className="text-xs text-stone-400">{g.required === 1 ? "Required" : g.maxPicks > 1 ? `Pick up to ${g.maxPicks}` : "Optional"}</div>
                </div>
                <div className="grid gap-2 mt-2.5">
                  {g.options.map((o) => {
                    const on = (sel[g.id] ?? []).includes(o.id);
                    const single = g.maxPicks <= 1;
                    return (
                      <button key={o.id} onClick={() => toggle(g, o)} aria-pressed={on}
                        className="flex items-center gap-3 px-3.5 min-h-12 rounded-xl border text-left text-[15px] transition duration-150 active:scale-[0.99]"
                        style={on ? { borderColor: brand, backgroundColor: `${brand}0f` } : { borderColor: "#e7e5e4" }}>
                        <span className={`w-5 h-5 ${single ? "rounded-full" : "rounded-md"} border-2 flex items-center justify-center shrink-0 transition duration-150`}
                          style={on ? { background: brand, borderColor: brand } : { borderColor: "#d6d3d1" }}>
                          {on && (single ? <span className="w-2 h-2 rounded-full bg-white" /> : <Check className="w-3.5 h-3.5 text-white" />)}
                        </span>
                        <span className={`flex-1 ${on ? "font-medium" : ""}`}>{o.name}</span>
                        <span className="tabular-nums text-stone-500">{o.priceDeltaCents ? `+${money(o.priceDeltaCents)}` : ""}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
            <div className="mt-6">
              <div className="font-semibold text-[15px] mb-2">Notes for the kitchen</div>
              <div className="flex flex-wrap gap-2 mb-2.5">
                {NOTE_CHIPS.map((chip) => {
                  const on = chips.includes(chip);
                  return (
                    <button key={chip} aria-pressed={on} onClick={() => setChips(on ? chips.filter((c) => c !== chip) : [...chips, chip])}
                      className={`min-h-9 px-3.5 rounded-full border text-[13px] font-medium transition duration-150 active:scale-[0.97] ${on ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-300 text-stone-700"}`}>{chip}</button>
                  );
                })}
              </div>
              <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className={`${inputCls} resize-none`} placeholder="Anything else?" />
              <input value={allergen} onChange={(e) => setAllergen(e.target.value)} className={`${inputCls} mt-2.5`} placeholder="Allergy note (optional)" />
            </div>
            <div className="h-2" />
          </div>
        </div>
        <div className="shrink-0 border-t border-stone-200 bg-white px-5 pt-3" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
          {missingRequired && <p className="text-xs text-amber-700 mb-2">Choose the required options first.</p>}
          <div className="flex items-center gap-3">
            <div className="flex items-center border border-stone-300 rounded-xl overflow-hidden">
              <button className="w-11 h-12 text-stone-600 transition active:bg-stone-100 flex items-center justify-center" onClick={() => setQty(Math.max(1, qty - 1))} aria-label="One less"><Minus className="w-5 h-5" /></button>
              <span className="w-8 text-center font-semibold tabular-nums">{qty}</span>
              <button className="w-11 h-12 text-stone-600 transition active:bg-stone-100 flex items-center justify-center" onClick={() => setQty(qty + 1)} aria-label="One more"><Plus className="w-5 h-5" /></button>
            </div>
            <button disabled={missingRequired} onClick={() => onAdd({
              key: `${item.id}-${Date.now()}`, itemId: item.id, name: item.name, unitCents: unit, qty,
              modifierIds: chosen.map((o) => o.id), modifierNames: chosen.map((o) => o.name),
              instructions: [...chips, notes.trim()].filter(Boolean).join("; "), allergenNote: allergen,
            })} className="btn-brand flex-1 min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100" style={{ background: brand }}>
              Add · {money(unit * qty)}
            </button>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function BillView({ state, post, onPaid, reload }: { state: State; post: (b: Record<string, unknown>) => Promise<{ ok: boolean; data: Record<string, never> }>; onPaid: () => void; reload: () => void }) {
  const bill = state.bill!;
  const [tip, setTip] = useState(15);
  const [msg, setMsg] = useState("");
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<"full" | "split">("full");
  const tipCents = Math.round((bill.subtotalCents * tip) / 100);
  const pay = async (extra: Record<string, unknown>) => {
    setMsg("");
    const { ok, data } = await post({ action: "pay", idempotencyKey: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, receiptEmail: email || undefined, ...extra });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Payment did not go through"); reload(); return; }
    const p = (data as { payment?: { status: string }; note?: string });
    if (p.payment?.status === "failed") { setMsg("Card declined (simulated). Try the other test card or pay cash."); return; }
    if (p.payment?.status === "pending_cash") { setMsg(p.note ?? "Show staff — they will confirm your cash."); reload(); return; }
    notifySuccess("Payment received.", "payment-received"); reload(); onPaid();
  };
  const makeShares = async () => {
    const { ok, data } = await post({ action: "makeShares", tipPercent: tip });
    if (!ok) setMsg((data as { error?: string }).error ?? "Could not split");
    reload();
  };
  return (
    <section className="px-4 mt-5">
      <div className={`${cardCls} p-5`}>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="font-display text-[22px]">Bill</h2>
          <span className="text-sm text-stone-500">{state.tableLabel}</span>
        </div>
        <div className="text-[15px] grid gap-1.5">
          {Object.entries(bill.perGuest).map(([gname, g]) => (
            <div key={gname} className="flex justify-between"><span>{gname}</span><span className="tabular-nums">{money(g.subtotalCents + g.taxCents)}</span></div>
          ))}
          <div className="border-t border-stone-100 mt-1.5 pt-2 flex justify-between"><span>Subtotal</span><span className="tabular-nums">{money(bill.subtotalCents)}</span></div>
          <div className="flex justify-between text-stone-500"><span>Tax (GST + PST)</span><span className="tabular-nums">{money(bill.taxCents)}</span></div>
          {bill.paidCents > 0 && <div className="flex justify-between text-emerald-700"><span>Paid so far</span><span className="tabular-nums">−{money(bill.paidCents)}</span></div>}
          <div className="flex justify-between items-baseline border-t border-stone-100 mt-1.5 pt-2.5"><span className="font-semibold">Due</span><span className="font-semibold text-xl tabular-nums">{money(bill.dueCents)}</span></div>
        </div>
        {bill.dueCents > 0 && (
          <>
            <div className="mt-5">
              <div className="flex items-baseline justify-between mb-2">
                <span className="text-sm font-medium">Tip <span className="font-normal text-stone-400">(on the pre-tax subtotal)</span></span>
                <span className="text-sm font-semibold tabular-nums">{money(tipCents)}</span>
              </div>
              <div className="flex gap-2">
                {state.restaurant.tipPresets.map((p) => (
                  <button key={p} onClick={() => setTip(p)} aria-pressed={tip === p} className={`flex-1 min-h-11 rounded-xl border text-sm font-medium transition duration-150 active:scale-[0.97] ${tip === p ? "bg-stone-900 text-white border-stone-900" : "border-stone-300 bg-white"}`}>{p}%</button>
                ))}
              </div>
            </div>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email for receipt (optional)" className={`${inputCls} mt-4`} />
            <div className="flex bg-stone-200/60 rounded-xl p-1 mt-4">
              <button onClick={() => setMode("full")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "full" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Pay in full</button>
              {state.splitAllowed && <button onClick={() => setMode("split")} className={`flex-1 min-h-10 rounded-lg text-sm transition duration-150 ${mode === "split" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Split the bill</button>}
            </div>
            {mode === "full" && (
              <div className="grid gap-2 mt-4">
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "ok" })} className="btn-brand w-full min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98]" style={{ background: state.restaurant.primaryColor }}>
                  Pay {money(bill.dueCents + tipCents)} by card (simulated)
                </button>
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "decline" })} className={`${btnOutline} w-full`}>Test a declined card</button>
                <button onClick={() => pay({ tipPercent: tip, method: "cash" })} className={`${btnOutline} w-full`}>Pay cash at the counter</button>
              </div>
            )}
            {mode === "split" && (
              <div className="mt-4 grid gap-2">
                {bill.shares.length === 0 && <button onClick={makeShares} className={`${btnOutline} w-full`}>Create shares for {Object.keys(bill.perGuest).length || 1} people</button>}
                {bill.shares.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 border border-stone-200 rounded-xl px-3.5 py-3 text-sm">
                    <span className="min-w-0"><span className="font-medium">{s.label}</span><span className="text-stone-500 tabular-nums"> · {money(s.amountCents)}</span></span>
                    {s.status === "open" && <button onClick={() => pay({ shareId: s.id, method: "card", cardToken: "ok" })} className="btn-brand min-h-10 px-4 rounded-lg text-white text-sm font-medium shrink-0 transition duration-150 active:scale-[0.97]" style={{ background: state.restaurant.primaryColor }}>Pay share</button>}
                    {s.status === "paid" && <span className="inline-flex items-center gap-1 text-emerald-700 font-medium bg-emerald-50 px-2.5 py-1 rounded-full text-xs shrink-0"><Check className="w-3.5 h-3.5" />Paid</span>}
                    {s.status === "written_off" && <span className="text-stone-500 bg-stone-100 px-2.5 py-1 rounded-full text-xs shrink-0">Written off</span>}
                  </div>
                ))}
                {bill.shares.some((s) => s.status === "open") && <p className="text-xs text-stone-500 leading-relaxed">If a share cannot be paid, staff can help: another guest can cover it, shares can be settled in cash at the counter, or a manager can write it off. The table cannot close while a balance is open.</p>}
              </div>
            )}
          </>
        )}
        {bill.dueCents <= 0 && (
          <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 mt-3 flex items-center gap-2"><Check className="w-4 h-4" />This bill is fully paid. Thank you.</p>
        )}
        {msg && <p className="text-sm mt-3 text-stone-700 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5">{msg}</p>}
        <p className="text-xs text-stone-400 mt-3">Card payments are simulated in this phase — no real card is charged.</p>
      </div>
    </section>
  );
}

function OptIn({ post, reward, setReward }: { post: (b: Record<string, unknown>) => Promise<{ ok: boolean; data: Record<string, never> }>; reward: { code: string; points: number } | null; setReward: (r: { code: string; points: number }) => void }) {
  const [form, setForm] = useState({ firstName: "", contact: "", bm: "", bd: "" });
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState("");
  if (reward) return <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm">
    <div className="text-stone-600">Your free appetizer code</div>
    <div className="font-mono font-bold tracking-[0.15em] text-xl mt-0.5">{reward.code}</div>
    <div className="text-stone-600 mt-1">Show it on your next visit within 14 days. You also earned {reward.points} points.</div>
  </div>;
  const submit = async () => {
    if (!consent) { setMsg("Please tick the consent box so we can send the reward."); return; }
    const { ok, data } = await post({ action: "optin", firstName: form.firstName, contact: form.contact, birthdayMonth: form.bm || undefined, birthdayDay: form.bd || undefined, consent: true });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Could not save"); return; }
    const d = data as unknown as { rewardCode: string; pointsEarned: number };
    setReward({ code: d.rewardCode, points: d.pointsEarned });
  };
  return (
    <div>
      <div className="font-semibold text-[15px]">Get a free appetizer on your next visit</div>
      <p className="text-xs text-stone-500 mt-1">Optional. Ordering never requires this — it is only for the reward.</p>
      <div className="grid gap-2.5 mt-3">
        <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="First name" className={inputCls} />
        <input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Phone or email" className={inputCls} />
        <div className="flex gap-2.5">
          <input value={form.bm} onChange={(e) => setForm({ ...form, bm: e.target.value })} placeholder="Birthday month" inputMode="numeric" className={inputCls} />
          <input value={form.bd} onChange={(e) => setForm({ ...form, bd: e.target.value })} placeholder="Day" inputMode="numeric" className={inputCls} />
        </div>
        <label className="flex gap-2.5 text-[13px] leading-relaxed text-stone-600 items-start py-1">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-stone-900" />
          <span>Yes, Ember &amp; Oak may send me this reward and occasional offers at the contact above. I can unsubscribe at any time.</span>
        </label>
        {msg && <p className="text-xs text-red-700">{msg}</p>}
        <button onClick={submit} className="min-h-12 rounded-xl bg-stone-900 text-white text-sm font-semibold transition duration-150 active:scale-[0.98]">Claim my reward</button>
      </div>
    </div>
  );
}
