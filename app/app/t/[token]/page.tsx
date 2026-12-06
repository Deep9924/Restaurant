"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { money, deviceId } from "@/app/_ui";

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
  tableOrders?: { id: number; guestName: string; status: string; items: { id: number; nameSnapshot: string; qty: number; priceSnapshotCents: number; status: string; modifiers: { name: string }[] }[] }[];
  bill?: { subtotalCents: number; taxCents: number; totalCents: number; paidCents: number; dueCents: number; perGuest: Record<string, { subtotalCents: number; taxCents: number }>; shares: { id: number; label: string; amountCents: number; status: string }[] };
  openCalls?: number;
}

const NOTE_CHIPS = ["No onion", "Extra spicy", "Less salt", "Allergy — see note"];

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

  const post = async (body: Record<string, unknown>) => {
    const res = await fetch(`/api/guest/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  };

  const cartTotal = useMemo(() => cart.reduce((a, l) => a + l.unitCents * l.qty, 0), [cart]);
  const brand = state?.restaurant.primaryColor ?? "#b3401e";

  if (err) return <main className="p-6 max-w-md mx-auto"><h1 className="font-display text-2xl mb-2">Table not found</h1><p className="text-stone-500">{err}</p></main>;
  if (!state) return <main className="p-6 text-stone-500">Loading…</main>;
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
    setCart([]); setMsg("Order sent — waiting for staff to confirm it."); setView("orders"); load();
  };

  const callWaiter = async (reason: string) => {
    const { ok, data } = await post({ action: "call", reason });
    setMsg(ok ? "Staff have been called." : (data.error ?? "Could not call staff"));
    load();
  };

  return (
    <main className="max-w-md mx-auto pb-28 bg-[#faf8f5] min-h-screen">
      <header className="relative">
        {r.coverUrl && <img src={r.coverUrl} alt="" className="w-full h-36 object-cover" />}
        <div className="px-4 pt-3">
          <h1 className="font-display text-3xl" style={{ color: brand }}>{r.name}</h1>
          <p className="text-sm text-stone-500">{r.tagline} · {state.tableLabel}</p>
          {!sessionOpen && <p className="mt-2 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">You can browse the menu. Ask staff to start your table when you are ready to order.</p>}
          {msg && <p className="mt-2 text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2">{msg}</p>}
        </div>
      </header>

      <nav className="flex gap-2 px-4 mt-3">
        {(["menu", "orders", "bill"] as const).map((v) => (
          <button key={v} onClick={() => setView(v)} className={`px-3 py-2 rounded-lg text-sm font-medium ${view === v ? "bg-stone-900 text-white" : "bg-white border border-stone-200"}`}>
            {v === "menu" ? "Menu" : v === "orders" ? "Table orders" : "Bill & pay"}
          </button>
        ))}
        <button onClick={() => callWaiter("Help")} className="ml-auto px-3 py-2 rounded-lg text-sm font-medium bg-white border border-stone-200">Call staff</button>
      </nav>

      {view === "menu" && (
        <>
          <div className="px-4 mt-3">
            <label className="text-sm text-stone-600">Your name (shown on your orders)
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Alex"
                className="mt-1 w-full border border-stone-300 rounded-lg px-3 py-2 bg-white" />
            </label>
          </div>
          <div className="sticky top-0 z-30 bg-[#faf8f5]/95 backdrop-blur px-4 py-2 mt-2 flex gap-2 overflow-x-auto">
            {state.menu.map((c) => (
              <a key={c.id} href={`#cat-${c.id}`} className="whitespace-nowrap px-3 py-1.5 rounded-full bg-white border border-stone-200 text-sm">{c.name}</a>
            ))}
          </div>
          {state.menu.map((c) => (
            <section key={c.id} id={`cat-${c.id}`} className="px-4 mt-4">
              <h2 className="font-display text-xl mb-2">{c.name}</h2>
              <div className="grid gap-3">
                {c.items.map((item) => (
                  <button key={item.id} onClick={() => sessionOpen && item.is86ed !== 1 && setDetail(item)}
                    className="flex gap-3 bg-white border border-stone-200 rounded-2xl p-3 text-left shadow-sm">
                    {item.photoUrl && <img src={item.photoUrl} alt={item.name} className="w-24 h-24 rounded-xl object-cover shrink-0" />}
                    <span className="flex-1 min-w-0">
                      <span className="flex justify-between gap-2"><span className="font-medium">{item.name}</span><span className="font-medium">{money(item.priceCents)}</span></span>
                      <span className="block text-sm text-stone-500 mt-0.5 line-clamp-2">{item.description}</span>
                      {item.allergens.length > 0 && <span className="block text-xs text-stone-400 mt-1">Contains: {item.allergens.join(", ")}</span>}
                      {item.is86ed === 1 && <span className="block text-xs font-medium text-red-700 mt-1">Sold out right now</span>}
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ))}
        </>
      )}

      {view === "orders" && (
        <section className="px-4 mt-4 grid gap-3">
          {(state.tableOrders ?? []).length === 0 && <p className="text-stone-500 text-sm">No orders yet for this table.</p>}
          {(state.tableOrders ?? []).map((o) => (
            <div key={o.id} className="bg-white border border-stone-200 rounded-xl p-3">
              <div className="flex justify-between text-sm"><span className="font-medium">{o.guestName}</span>
                <span className="text-stone-500">{o.status === "pending" ? "Waiting for staff to confirm" : o.status === "in_kitchen" ? "In the kitchen" : "Served"}</span></div>
              <ul className="mt-1 text-sm text-stone-600">
                {o.items.map((i) => <li key={i.id}>{i.qty} × {i.nameSnapshot}{i.modifiers.length ? ` (${i.modifiers.map((m) => m.name).join(", ")})` : ""} — {money(i.priceSnapshotCents * i.qty)}</li>)}
              </ul>
            </div>
          ))}
          <div className="flex gap-2">
            {["Water", "Bill", "Help", "Other"].map((reason) => (
              <button key={reason} onClick={() => callWaiter(reason)} className="px-3 py-2 bg-white border border-stone-200 rounded-lg text-sm">Call: {reason}</button>
            ))}
          </div>
        </section>
      )}

      {view === "bill" && state.bill && (
        <BillView state={state} post={post} onPaid={() => { setView("done"); load(); }} reload={load} />
      )}
      {view === "done" && (
        <section className="px-4 mt-4">
          <div className="bg-white border border-stone-200 rounded-xl p-4">
            <h2 className="font-display text-xl mb-1">Thank you</h2>
            <p className="text-sm text-stone-500">Your bill is settled. A copy of your receipt can be emailed from the pay screen.</p>
            {r.reviewUrl && <a href={r.reviewUrl} target="_blank" rel="noreferrer" className="inline-block mt-3 px-3 py-2 rounded-lg text-white text-sm font-medium" style={{ background: brand }}>Leave a review</a>}
            <OptIn post={post} reward={reward} setReward={setReward} />
          </div>
        </section>
      )}

      {view === "menu" && cart.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 z-40">
          <div className="max-w-md mx-auto m-3 bg-stone-900 text-white rounded-2xl p-3 shadow-lg">
            <div className="max-h-40 overflow-y-auto text-sm mb-2">
              {cart.map((l) => (
                <div key={l.key} className="flex justify-between py-0.5">
                  <span>{l.qty} × {l.name}{l.modifierNames.length ? ` (${l.modifierNames.join(", ")})` : ""}</span>
                  <span className="flex gap-2"><span>{money(l.unitCents * l.qty)}</span>
                    <button className="text-stone-400" onClick={() => setCart(cart.filter((x) => x.key !== l.key))}>remove</button></span>
                </div>
              ))}
            </div>
            <button disabled={!sessionOpen} onClick={submitOrder} className="w-full py-3 rounded-xl font-medium disabled:opacity-50" style={{ background: brand }}>
              Send order · {money(cartTotal)}
            </button>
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
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end justify-center" onClick={onClose}>
      <div className="bg-white w-full max-w-md max-h-[88vh] overflow-y-auto rounded-t-3xl" onClick={(e) => e.stopPropagation()}>
        {item.photoUrl && <img src={item.photoUrl} alt={item.name} className="w-full h-52 object-cover" />}
        <div className="p-4">
          <div className="flex justify-between"><h3 className="font-display text-2xl">{item.name}</h3><span className="font-medium">{money(item.priceCents)}</span></div>
          <p className="text-sm text-stone-500 mt-1">{item.description}</p>
          {item.allergens.length > 0 && <p className="text-xs text-stone-400 mt-1">Contains: {item.allergens.join(", ")}</p>}
          {item.modifierGroups.map((g) => (
            <div key={g.id} className="mt-4">
              <div className="text-sm font-medium">{g.name}{g.required === 1 ? " · required" : ""}</div>
              <div className="grid gap-1.5 mt-1.5">
                {g.options.map((o) => {
                  const on = (sel[g.id] ?? []).includes(o.id);
                  return (
                    <button key={o.id} onClick={() => toggle(g, o)} className={`flex justify-between px-3 py-2 rounded-lg border text-sm ${on ? "border-stone-900 bg-stone-50 font-medium" : "border-stone-200"}`}>
                      <span>{o.name}</span><span>{o.priceDeltaCents ? `+${money(o.priceDeltaCents)}` : ""}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
          <div className="mt-4">
            <div className="text-sm font-medium mb-1.5">Notes for the kitchen</div>
            <div className="flex flex-wrap gap-1.5 mb-2">
              {NOTE_CHIPS.map((chip) => (
                <button key={chip} onClick={() => setNotes(notes ? `${notes}; ${chip}` : chip)} className="px-2.5 py-1 rounded-full bg-stone-100 border border-stone-200 text-xs">{chip}</button>
              ))}
            </div>
            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm" placeholder="Anything else?" />
            <input value={allergen} onChange={(e) => setAllergen(e.target.value)} className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm mt-2" placeholder="Allergy note (optional)" />
          </div>
          <div className="flex items-center gap-3 mt-4">
            <div className="flex items-center border border-stone-300 rounded-lg">
              <button className="px-3 py-2" onClick={() => setQty(Math.max(1, qty - 1))}>−</button>
              <span className="w-8 text-center">{qty}</span>
              <button className="px-3 py-2" onClick={() => setQty(qty + 1)}>+</button>
            </div>
            <button disabled={missingRequired} onClick={() => onAdd({
              key: `${item.id}-${Date.now()}`, itemId: item.id, name: item.name, unitCents: unit, qty,
              modifierIds: chosen.map((o) => o.id), modifierNames: chosen.map((o) => o.name),
              instructions: notes, allergenNote: allergen,
            })} className="flex-1 py-3 rounded-xl text-white font-medium disabled:opacity-50" style={{ background: brand }}>
              Add · {money(unit * qty)}
            </button>
          </div>
          {missingRequired && <p className="text-xs text-amber-700 mt-2">Choose the required options first.</p>}
        </div>
      </div>
    </div>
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
    setMsg("Payment received."); reload(); onPaid();
  };
  const makeShares = async () => {
    const { ok, data } = await post({ action: "makeShares", tipPercent: tip });
    if (!ok) setMsg((data as { error?: string }).error ?? "Could not split");
    reload();
  };
  return (
    <section className="px-4 mt-4">
      <div className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-display text-xl mb-2">Bill — {state.tableLabel}</h2>
        <div className="text-sm grid gap-1">
          {Object.entries(bill.perGuest).map(([gname, g]) => (
            <div key={gname} className="flex justify-between"><span>{gname}</span><span>{money(g.subtotalCents + g.taxCents)}</span></div>
          ))}
          <div className="border-t border-stone-100 mt-1 pt-1 flex justify-between"><span>Subtotal</span><span>{money(bill.subtotalCents)}</span></div>
          <div className="flex justify-between text-stone-500"><span>Tax (GST + PST)</span><span>{money(bill.taxCents)}</span></div>
          {bill.paidCents > 0 && <div className="flex justify-between text-emerald-700"><span>Paid so far</span><span>−{money(bill.paidCents)}</span></div>}
          <div className="flex justify-between font-medium"><span>Due</span><span>{money(bill.dueCents)}</span></div>
        </div>
        {bill.dueCents > 0 && (
          <>
            <div className="mt-3">
              <div className="text-sm font-medium mb-1.5">Tip (on the pre-tax subtotal)</div>
              <div className="flex gap-1.5">
                {state.restaurant.tipPresets.map((p) => (
                  <button key={p} onClick={() => setTip(p)} className={`px-3 py-1.5 rounded-lg border text-sm ${tip === p ? "bg-stone-900 text-white" : "border-stone-200"}`}>{p}%</button>
                ))}
                <span className="ml-auto text-sm self-center">{money(tipCents)}</span>
              </div>
            </div>
            <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email for receipt (optional)" className="w-full border border-stone-300 rounded-lg px-3 py-2 text-sm mt-3" />
            <div className="flex gap-2 mt-3">
              <button onClick={() => setMode("full")} className={`px-3 py-1.5 rounded-lg border text-sm ${mode === "full" ? "bg-stone-900 text-white" : "border-stone-200"}`}>Pay in full</button>
              {state.splitAllowed && <button onClick={() => setMode("split")} className={`px-3 py-1.5 rounded-lg border text-sm ${mode === "split" ? "bg-stone-900 text-white" : "border-stone-200"}`}>Split the bill</button>}
            </div>
            {mode === "full" && (
              <div className="grid gap-2 mt-3">
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "ok" })} className="w-full py-3 rounded-xl text-white font-medium" style={{ background: state.restaurant.primaryColor }}>
                  Pay {money(bill.dueCents + tipCents)} by card (simulated)
                </button>
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "decline" })} className="w-full py-2.5 rounded-xl border border-stone-300 text-sm">Test a declined card</button>
                <button onClick={() => pay({ tipPercent: tip, method: "cash" })} className="w-full py-2.5 rounded-xl border border-stone-300 text-sm">Pay cash at the counter</button>
              </div>
            )}
            {mode === "split" && (
              <div className="mt-3 grid gap-2">
                {bill.shares.length === 0 && <button onClick={makeShares} className="w-full py-2.5 rounded-xl border border-stone-300 text-sm">Create shares for {Object.keys(bill.perGuest).length || 1} people</button>}
                {bill.shares.map((s) => (
                  <div key={s.id} className="flex items-center justify-between border border-stone-200 rounded-lg px-3 py-2 text-sm">
                    <span>{s.label} — {money(s.amountCents)}</span>
                    {s.status === "open" && <button onClick={() => pay({ shareId: s.id, method: "card", cardToken: "ok" })} className="px-3 py-1.5 rounded-lg text-white" style={{ background: state.restaurant.primaryColor }}>Pay share</button>}
                    {s.status === "paid" && <span className="text-emerald-700 font-medium">Paid</span>}
                    {s.status === "written_off" && <span className="text-stone-500">Written off</span>}
                  </div>
                ))}
                {bill.shares.some((s) => s.status === "open") && <p className="text-xs text-stone-500">If a share cannot be paid, staff can help: another guest can cover it, shares can be settled in cash at the counter, or a manager can write it off. The table cannot close while a balance is open.</p>}
              </div>
            )}
          </>
        )}
        {bill.dueCents <= 0 && <p className="text-sm text-emerald-700 mt-2">This bill is fully paid. Thank you.</p>}
        {msg && <p className="text-sm mt-2 text-stone-700 bg-stone-50 border border-stone-200 rounded-lg px-3 py-2">{msg}</p>}
        <p className="text-xs text-stone-400 mt-3">Card payments are simulated in this phase — no real card is charged.</p>
      </div>
    </section>
  );
}

function OptIn({ post, reward, setReward }: { post: (b: Record<string, unknown>) => Promise<{ ok: boolean; data: Record<string, never> }>; reward: { code: string; points: number } | null; setReward: (r: { code: string; points: number }) => void }) {
  const [form, setForm] = useState({ firstName: "", contact: "", bm: "", bd: "" });
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState("");
  if (reward) return <div className="mt-4 bg-amber-50 border border-amber-200 rounded-xl p-3 text-sm">
    <div className="font-medium">Your free appetizer code: {reward.code}</div>
    <div className="text-stone-600">Show it on your next visit within 14 days. You also earned {reward.points} points.</div>
  </div>;
  const submit = async () => {
    if (!consent) { setMsg("Please tick the consent box so we can send the reward."); return; }
    const { ok, data } = await post({ action: "optin", firstName: form.firstName, contact: form.contact, birthdayMonth: form.bm || undefined, birthdayDay: form.bd || undefined, consent: true });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Could not save"); return; }
    const d = data as unknown as { rewardCode: string; pointsEarned: number };
    setReward({ code: d.rewardCode, points: d.pointsEarned });
  };
  return (
    <div className="mt-4 border-t border-stone-100 pt-3">
      <div className="font-medium text-sm">Get a free appetizer on your next visit</div>
      <p className="text-xs text-stone-500 mt-0.5">Optional. Ordering never requires this — it is only for the reward.</p>
      <div className="grid gap-2 mt-2">
        <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="First name" className="border border-stone-300 rounded-lg px-3 py-2 text-sm" />
        <input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Phone or email" className="border border-stone-300 rounded-lg px-3 py-2 text-sm" />
        <div className="flex gap-2">
          <input value={form.bm} onChange={(e) => setForm({ ...form, bm: e.target.value })} placeholder="Birthday month" inputMode="numeric" className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-1/2" />
          <input value={form.bd} onChange={(e) => setForm({ ...form, bd: e.target.value })} placeholder="Day" inputMode="numeric" className="border border-stone-300 rounded-lg px-3 py-2 text-sm w-1/2" />
        </div>
        <label className="flex gap-2 text-xs text-stone-600 items-start">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
          <span>Yes, Ember &amp; Oak may send me this reward and occasional offers at the contact above. I can unsubscribe at any time.</span>
        </label>
        {msg && <p className="text-xs text-red-700">{msg}</p>}
        <button onClick={submit} className="py-2.5 rounded-lg bg-stone-900 text-white text-sm font-medium">Claim my reward</button>
      </div>
    </div>
  );
}
