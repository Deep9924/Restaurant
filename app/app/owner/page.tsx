"use client";
import { useCallback, useEffect, useState } from "react";
import { money } from "@/app/_ui";

interface OwnerState {
  restaurant: {
    id: number; name: string; tagline: string; address: string; primaryColor: string; accentColor: string;
    coverUrl: string; reviewUrl: string; gstBps: number; pstBps: number; liquorBps: number;
    perimeterLat: string; perimeterLng: string; perimeterRadiusM: number; tipPresets: number[];
    delivery: { providers?: { drive?: { on: boolean; feeCents: number }; uber?: { on: boolean }; skip?: { on: boolean; feeCents: number } }; routingMode?: string; feePayer?: string; radiusKm?: number; prepPaddingMin?: number };
    split: { allowed: boolean };
  };
  menu: { id: number; name: string; items: Item[] }[];
  tables: { id: number; label: string; seats: number; section: string; qrToken: string; active: number }[];
  staff: { id: number; name: string; role: string; email: string | null; active: number }[];
  screens: { id: number; name: string; role: string; code: string; status: string; lastSeenAt: number | null }[];
  stations: { id: number; name: string }[];
  report: { ordersToday: number; salesCents: number; tipsCents: number; paymentsToday: number; byKind: Record<string, number>; rewardsIssued: number };
  setup: Record<string, boolean>;
  audit: { id: number; actor: string; action: string; detail: string; createdAt: number }[];
}
interface Item { id: number; name: string; description: string; priceCents: number; photoUrl: string; categoryId: number; stationId: number; is86ed: number; isAlcohol: number; spiceLevel: number; allergens: string[]; tags: string[]; modifierGroups: { id: number; name: string; required: number; maxPicks: number; options: { id: number; name: string; priceDeltaCents: number }[] }[] }

const SETUP_STEPS: [string, string][] = [
  ["business", "Business basics — name, address, tax rates"],
  ["branding", "Branding — colours and cover photo"],
  ["floor", "Floor — tables and sections"],
  ["perimeter", "Perimeter — ordering area set and tested"],
  ["menu", "Menu — at least five items with photos"],
  ["tablesQr", "Tables & QR stands printed"],
  ["staff", "Staff added with PINs"],
  ["payments", "Payments — test mode confirmed and split-bill choice made"],
  ["testRun", "Test run — a full order placed, approved, cooked and paid"],
  ["goLive", "Go live"],
];
const MANUAL_STEPS = new Set(["payments", "goLive"]);

export default function OwnerPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [state, setState] = useState<OwnerState | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [msg, setMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/owner");
    if (res.status === 401 || res.status === 403) { setAuthed(false); return; }
    const data = await res.json().catch(() => null);
    if (data) { setState(data); setAuthed(true); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const act = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/owner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setMsg(data.error ?? "That did not work"); else setMsg("");
    load();
    return data;
  };

  if (authed === null) return <main className="p-6 text-stone-500">Loading…</main>;
  if (!authed) return <OwnerLogin onDone={() => { setAuthed(true); load(); }} />;
  if (!state) return <main className="p-6 text-stone-500">Loading…</main>;
  const r = state.restaurant;
  const doneCount = SETUP_STEPS.filter(([k]) => state.setup[k]).length;

  return (
    <main className="min-h-screen bg-stone-50">
      <header className="bg-white border-b border-stone-200 px-4 py-3 flex flex-wrap items-center gap-2">
        <h1 className="font-display text-xl mr-2">{r.name} — Owner</h1>
        {["dashboard", "menu", "tables", "settings", "staff", "screens", "setup"].map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`px-3 py-1.5 rounded-lg text-sm capitalize ${tab === t ? "bg-stone-900 text-white" : "bg-white border border-stone-200"}`}>{t === "tables" ? "Tables & QR" : t}</button>
        ))}
        <span className="ml-auto text-sm text-stone-500">Setup: {doneCount} of 10 done</span>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-lg px-3 py-2">{msg}</p>}
      <div className="p-4 max-w-6xl mx-auto">
        {tab === "dashboard" && (
          <div className="grid gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[["Sales today", money(state.report.salesCents)], ["Orders today", String(state.report.ordersToday)], ["Tips today", money(state.report.tipsCents)], ["Rewards issued", String(state.report.rewardsIssued)]].map(([k, v]) => (
                <div key={k} className="bg-white border border-stone-200 rounded-xl p-4"><div className="text-sm text-stone-500">{k}</div><div className="text-2xl font-medium mt-0.5">{v}</div></div>
              ))}
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4 text-sm">
              <h2 className="font-medium mb-2">Orders by type today</h2>
              {Object.entries(state.report.byKind).length === 0 && <p className="text-stone-500">No orders yet today.</p>}
              {Object.entries(state.report.byKind).map(([k, v]) => <div key={k} className="flex justify-between py-0.5"><span className="capitalize">{k.replace("web-", "Website ")}</span><span>{v}</span></div>)}
            </div>
            <div className="bg-white border border-stone-200 rounded-xl p-4 text-sm">
              <h2 className="font-medium mb-2">Recent activity</h2>
              {state.audit.length === 0 && <p className="text-stone-500">Nothing yet.</p>}
              {state.audit.map((a) => <div key={a.id} className="flex gap-2 py-0.5 text-stone-600"><span>{a.actor}</span><span>{a.action}</span><span className="text-stone-400">{a.detail}</span></div>)}
            </div>
          </div>
        )}
        {tab === "menu" && <MenuTab state={state} act={act} />}
        {tab === "tables" && <TablesTab state={state} act={act} />}
        {tab === "settings" && <SettingsTab state={state} act={act} setMsg={setMsg} />}
        {tab === "staff" && <StaffTab state={state} act={act} />}
        {tab === "screens" && <ScreensTab state={state} act={act} />}
        {tab === "setup" && (
          <div className="bg-white border border-stone-200 rounded-xl p-4 max-w-2xl">
            <h2 className="font-medium mb-1">Setup checklist</h2>
            <p className="text-sm text-stone-500 mb-3">Steps tick themselves off as you complete them. Payments and Go live are confirmed by you.</p>
            <div className="grid gap-2">
              {SETUP_STEPS.map(([key, label], i) => (
                <div key={key} className="flex items-center gap-2 text-sm border border-stone-100 rounded-lg px-3 py-2">
                  <span className={`w-5 h-5 rounded-full flex items-center justify-center text-xs ${state.setup[key] ? "bg-emerald-600 text-white" : "bg-stone-100 text-stone-400"}`}>{state.setup[key] ? "✓" : i + 1}</span>
                  <span className={state.setup[key] ? "" : "text-stone-600"}>{label}</span>
                  {MANUAL_STEPS.has(key) && !state.setup[key] && <button onClick={() => act({ action: "setupStep", step: key, done: true })} className="ml-auto px-2.5 py-1 border border-stone-300 rounded-md">Confirm done</button>}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function OwnerLogin({ onDone }: { onDone: () => void }) {
  const [email, setEmail] = useState(""); const [password, setPassword] = useState(""); const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const submit = async (body: Record<string, unknown>) => {
    setErr("");
    const res = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(data.error ?? "Sign-in failed"); return; }
    if (!["owner", "manager"].includes(data.staff.role)) { setErr("That account does not have owner access."); return; }
    onDone();
  };
  return (
    <main className="min-h-screen flex items-center justify-center bg-stone-100 p-4">
      <div className="bg-white rounded-2xl border border-stone-200 p-6 w-full max-w-sm">
        <h1 className="font-display text-xl mb-1">Owner sign-in</h1>
        <p className="text-sm text-stone-500 mb-4">Use the owner email and password, or an owner/manager PIN.</p>
        <div className="grid gap-2">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className="border border-stone-300 rounded-lg px-3 py-2.5" />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password" className="border border-stone-300 rounded-lg px-3 py-2.5" />
          <button onClick={() => submit({ email, password })} className="py-2.5 bg-stone-900 text-white rounded-lg font-medium">Sign in</button>
          <div className="text-center text-xs text-stone-400">or</div>
          <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="PIN" className="border border-stone-300 rounded-lg px-3 py-2.5 text-center tracking-[0.4em]" />
          <button onClick={() => submit({ pin })} className="py-2.5 border border-stone-300 rounded-lg font-medium">Sign in with PIN</button>
          {err && <p className="text-sm text-red-700">{err}</p>}
        </div>
      </div>
    </main>
  );
}

function MenuTab({ state, act }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>> }) {
  const [form, setForm] = useState({ name: "", description: "", price: "", categoryId: "", stationId: "", photoUrl: "", isAlcohol: false });
  const [newCat, setNewCat] = useState("");
  const [modForm, setModForm] = useState({ itemId: "", name: "", options: "" });
  const submitItem = async () => {
    await act({ action: "saveItem", item: { name: form.name, description: form.description, priceCents: Math.round(parseFloat(form.price || "0") * 100), categoryId: Number(form.categoryId), stationId: Number(form.stationId), photoUrl: form.photoUrl, isAlcohol: form.isAlcohol, allergens: [], tags: [] } });
    setForm({ name: "", description: "", price: "", categoryId: "", stationId: "", photoUrl: "", isAlcohol: false });
  };
  return (
    <div className="grid gap-4">
      {state.menu.map((c) => (
        <section key={c.id} className="bg-white border border-stone-200 rounded-xl p-4">
          <div className="flex items-center gap-2 mb-2"><h2 className="font-medium">{c.name}</h2>
            <button onClick={() => act({ action: "deleteCategory", id: c.id })} className="text-xs text-stone-400 underline ml-auto">delete category</button></div>
          <div className="grid gap-2">
            {c.items.map((i) => (
              <div key={i.id} className="flex items-center gap-3 text-sm border border-stone-100 rounded-lg px-3 py-2">
                {i.photoUrl && <img src={i.photoUrl} alt="" className="w-10 h-10 rounded-md object-cover" />}
                <span className="font-medium">{i.name}</span><span className="text-stone-500">{money(i.priceCents)}</span>
                {i.is86ed === 1 && <span className="text-red-700 text-xs font-medium">sold out</span>}
                <span className="ml-auto flex gap-2">
                  <button onClick={() => act({ action: "toggle86", id: i.id })} className="px-2.5 py-1 border border-stone-300 rounded-md">{i.is86ed ? "Back on sale" : "Mark sold out"}</button>
                  <button onClick={() => act({ action: "deleteItem", id: i.id })} className="px-2.5 py-1 border border-stone-300 rounded-md text-stone-500">Remove</button>
                </span>
              </div>
            ))}
            {c.items.map((i) => i.modifierGroups.length > 0 && (
              <div key={`mg-${i.id}`} className="text-xs text-stone-500 pl-3">
                {i.name}: {i.modifierGroups.map((g) => `${g.name} (${g.options.map((o) => o.name).join(", ")})`).join(" · ")}
              </div>
            ))}
          </div>
        </section>
      ))}
      <section className="bg-white border border-stone-200 rounded-xl p-4 text-sm">
        <h2 className="font-medium mb-2">Add an item</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="border border-stone-300 rounded-lg px-3 py-2" />
          <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Price e.g. 12.50" className="border border-stone-300 rounded-lg px-3 py-2" />
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className="border border-stone-300 rounded-lg px-3 py-2 sm:col-span-2" />
          <input value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="Photo URL" className="border border-stone-300 rounded-lg px-3 py-2 sm:col-span-2" />
          <select value={form.categoryId} onChange={(e) => setForm({ ...form, categoryId: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2">
            <option value="">Category…</option>{state.menu.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
          <select value={form.stationId} onChange={(e) => setForm({ ...form, stationId: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2">
            <option value="">Kitchen station…</option>{state.stations.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="flex gap-2 items-center"><input type="checkbox" checked={form.isAlcohol} onChange={(e) => setForm({ ...form, isAlcohol: e.target.checked })} /> Alcohol (liquor tax applies)</label>
        </div>
        <button onClick={submitItem} className="mt-3 px-4 py-2 bg-stone-900 text-white rounded-lg">Add item</button>
        <div className="flex gap-2 mt-4">
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" className="border border-stone-300 rounded-lg px-3 py-2 flex-1" />
          <button onClick={() => { act({ action: "addCategory", name: newCat }); setNewCat(""); }} className="px-3 py-2 border border-stone-300 rounded-lg">Add category</button>
        </div>
        <div className="mt-4 border-t border-stone-100 pt-3">
          <div className="font-medium mb-1">Add modifier group to an item</div>
          <div className="grid sm:grid-cols-3 gap-2">
            <select value={modForm.itemId} onChange={(e) => setModForm({ ...modForm, itemId: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2">
              <option value="">Item…</option>{state.menu.flatMap((c) => c.items).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
            </select>
            <input value={modForm.name} onChange={(e) => setModForm({ ...modForm, name: e.target.value })} placeholder="Group name e.g. Size" className="border border-stone-300 rounded-lg px-3 py-2" />
            <input value={modForm.options} onChange={(e) => setModForm({ ...modForm, options: e.target.value })} placeholder="Options: Small:0, Large:300" className="border border-stone-300 rounded-lg px-3 py-2" />
          </div>
          <button onClick={() => {
            const options = modForm.options.split(",").map((s) => { const [n, p] = s.split(":"); return { name: (n ?? "").trim(), priceDeltaCents: Number(p ?? 0) }; }).filter((o) => o.name);
            act({ action: "addModifierGroup", itemId: Number(modForm.itemId), name: modForm.name, options, maxPicks: 1 });
            setModForm({ itemId: "", name: "", options: "" });
          }} className="mt-2 px-3 py-2 border border-stone-300 rounded-lg">Add modifier group</button>
        </div>
      </section>
    </div>
  );
}

function TablesTab({ state, act }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>> }) {
  const [form, setForm] = useState({ label: "", seats: "4", section: "Dining room" });
  const base = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="grid gap-4">
      <div className="bg-white border border-stone-200 rounded-xl p-4">
        <div className="flex items-center mb-2"><h2 className="font-medium">Tables</h2>
          <a href="/owner/qr-print" target="_blank" className="ml-auto text-sm px-3 py-1.5 border border-stone-300 rounded-lg">Print QR stands sheet</a></div>
        <div className="grid gap-2 text-sm">
          {state.tables.filter((t) => t.active === 1).map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-2 border border-stone-100 rounded-lg px-3 py-2">
              <span className="font-medium">Table {t.label}</span><span className="text-stone-500">{t.section} · {t.seats} seats</span>
              <a href={`/t/${t.qrToken}`} target="_blank" className="text-stone-600 underline break-all">{base}/t/{t.qrToken}</a>
              <span className="ml-auto flex gap-2">
                <button onClick={() => act({ action: "rotateToken", id: t.id })} className="px-2.5 py-1 border border-stone-300 rounded-md">Replace QR code</button>
                <button onClick={() => act({ action: "deleteTable", id: t.id })} className="px-2.5 py-1 border border-stone-300 rounded-md text-stone-500">Remove</button>
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-3 text-sm">
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label e.g. 9" className="border border-stone-300 rounded-lg px-3 py-2 w-28" />
          <input value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} placeholder="Seats" inputMode="numeric" className="border border-stone-300 rounded-lg px-3 py-2 w-24" />
          <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="Section" className="border border-stone-300 rounded-lg px-3 py-2" />
          <button onClick={() => { act({ action: "addTable", label: form.label, seats: Number(form.seats), section: form.section }); setForm({ label: "", seats: "4", section: "Dining room" }); }} className="px-3 py-2 bg-stone-900 text-white rounded-lg">Add table</button>
        </div>
        <p className="text-xs text-stone-400 mt-2">QR codes are printed once and stay the same. “Replace QR code” is only for a lost or damaged stand — the old code stops working.</p>
      </div>
    </div>
  );
}

function SettingsTab({ state, act, setMsg }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>>; setMsg: (m: string) => void }) {
  const r = state.restaurant;
  const [f, setF] = useState({
    name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor,
    coverUrl: r.coverUrl, reviewUrl: r.reviewUrl, gstBps: String(r.gstBps), pstBps: String(r.pstBps), liquorBps: String(r.liquorBps),
    perimeterLat: r.perimeterLat, perimeterLng: r.perimeterLng, perimeterRadiusM: String(r.perimeterRadiusM),
  });
  const [d, setD] = useState({
    driveOn: r.delivery.providers?.drive?.on ?? true, driveFee: String((r.delivery.providers?.drive?.feeCents ?? 850) / 100),
    uberOn: r.delivery.providers?.uber?.on ?? true, skipOn: r.delivery.providers?.skip?.on ?? true, skipFee: String((r.delivery.providers?.skip?.feeCents ?? 795) / 100),
    routingMode: r.delivery.routingMode ?? "cheapest", feePayer: r.delivery.feePayer ?? "guest",
    radiusKm: String(r.delivery.radiusKm ?? 8), prepPaddingMin: String(r.delivery.prepPaddingMin ?? 10),
  });
  const [splitAllowed, setSplitAllowed] = useState(r.split.allowed);
  const save = async () => {
    await act({
      action: "saveSettings", ...f,
      gstBps: Number(f.gstBps), pstBps: Number(f.pstBps), liquorBps: Number(f.liquorBps), perimeterRadiusM: Number(f.perimeterRadiusM),
      delivery: {
        providers: { drive: { on: d.driveOn, feeCents: Math.round(parseFloat(d.driveFee || "8.50") * 100) }, uber: { on: d.uberOn }, skip: { on: d.skipOn, feeCents: Math.round(parseFloat(d.skipFee || "7.95") * 100) } },
        routingMode: d.routingMode, feePayer: d.feePayer, radiusKm: Number(d.radiusKm), prepPaddingMin: Number(d.prepPaddingMin),
      },
      split: { allowed: splitAllowed },
    });
    setMsg("");
  };
  const inp = "border border-stone-300 rounded-lg px-3 py-2 w-full";
  return (
    <div className="grid gap-4 max-w-3xl text-sm">
      <section className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-medium mb-2">Business & branding</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Restaurant name" className={inp} />
          <input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} placeholder="Tagline" className={inp} />
          <input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Address" className={`${inp} sm:col-span-2`} />
          <input value={f.coverUrl} onChange={(e) => setF({ ...f, coverUrl: e.target.value })} placeholder="Cover photo URL" className={`${inp} sm:col-span-2`} />
          <input value={f.reviewUrl} onChange={(e) => setF({ ...f, reviewUrl: e.target.value })} placeholder="Google review link" className={`${inp} sm:col-span-2`} />
          <label>Primary colour<input type="color" value={f.primaryColor} onChange={(e) => setF({ ...f, primaryColor: e.target.value })} className="ml-2 align-middle" /></label>
          <label>Accent colour<input type="color" value={f.accentColor} onChange={(e) => setF({ ...f, accentColor: e.target.value })} className="ml-2 align-middle" /></label>
        </div>
      </section>
      <section className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-medium mb-2">Tax (Saskatchewan defaults)</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>GST (basis points)<input value={f.gstBps} onChange={(e) => setF({ ...f, gstBps: e.target.value })} className={inp} /></label>
          <label>PST (basis points)<input value={f.pstBps} onChange={(e) => setF({ ...f, pstBps: e.target.value })} className={inp} /></label>
          <label>Liquor tax (basis points)<input value={f.liquorBps} onChange={(e) => setF({ ...f, liquorBps: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">500 = 5%. Tips are calculated on the pre-tax subtotal.</p>
      </section>
      <section className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-medium mb-2">Ordering perimeter</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>Centre latitude<input value={f.perimeterLat} onChange={(e) => setF({ ...f, perimeterLat: e.target.value })} className={inp} /></label>
          <label>Centre longitude<input value={f.perimeterLng} onChange={(e) => setF({ ...f, perimeterLng: e.target.value })} className={inp} /></label>
          <label>Radius (metres)<input value={f.perimeterRadiusM} onChange={(e) => setF({ ...f, perimeterRadiusM: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">Only ever a flag on an order for staff to check — it never blocks a guest.</p>
      </section>
      <section className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-medium mb-2">Bill splitting</h2>
        <label className="flex gap-2 items-center"><input type="checkbox" checked={splitAllowed} onChange={(e) => setSplitAllowed(e.target.checked)} /> Allow guests to split the bill</label>
        <p className="text-xs text-stone-400 mt-1">Card payments cost 2.9% + 30¢ each. Splitting a $120 bill four ways costs about 90¢ more in fixed fees than one payment; eight ways, about $2.10 more. Turn this off to keep one payment per table.</p>
      </section>
      <section className="bg-white border border-stone-200 rounded-xl p-4">
        <h2 className="font-medium mb-2">Delivery (website orders)</h2>
        <p className="text-xs text-stone-400 mb-2">Courier quotes are simulated in this phase — no live DoorDash, Uber or Skip account is connected.</p>
        <div className="grid gap-2">
          <label className="flex gap-2 items-center"><input type="checkbox" checked={d.driveOn} onChange={(e) => setD({ ...d, driveOn: e.target.checked })} /> DoorDash Drive — flat fee $<input value={d.driveFee} onChange={(e) => setD({ ...d, driveFee: e.target.value })} className="border border-stone-300 rounded px-2 py-1 w-20" /> per delivery</label>
          <label className="flex gap-2 items-center"><input type="checkbox" checked={d.uberOn} onChange={(e) => setD({ ...d, uberOn: e.target.checked })} /> Uber Direct — priced by distance</label>
          <label className="flex gap-2 items-center"><input type="checkbox" checked={d.skipOn} onChange={(e) => setD({ ...d, skipOn: e.target.checked })} /> SkipGo — flat fee $<input value={d.skipFee} onChange={(e) => setD({ ...d, skipFee: e.target.value })} className="border border-stone-300 rounded px-2 py-1 w-20" /> per delivery</label>
          <div className="grid grid-cols-3 gap-2 mt-1">
            <label>Choose courier by
              <select value={d.routingMode} onChange={(e) => setD({ ...d, routingMode: e.target.value })} className={inp}>
                <option value="cheapest">Lowest fee</option><option value="fastest">Fastest</option><option value="preferred">Preferred provider</option>
              </select></label>
            <label>Delivery fee paid by
              <select value={d.feePayer} onChange={(e) => setD({ ...d, feePayer: e.target.value })} className={inp}>
                <option value="guest">Guest</option><option value="split">Split</option><option value="restaurant">Restaurant</option>
              </select></label>
            <label>Radius (km)<input value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} className={inp} /></label>
          </div>
        </div>
      </section>
      <button onClick={save} className="px-4 py-2.5 bg-stone-900 text-white rounded-lg font-medium justify-self-start">Save settings</button>
    </div>
  );
}

function StaffTab({ state, act }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>> }) {
  const [form, setForm] = useState({ name: "", role: "server", pin: "" });
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-4 max-w-2xl text-sm">
      <h2 className="font-medium mb-2">Staff & PINs</h2>
      <div className="grid gap-2">
        {state.staff.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-lg px-3 py-2">
            <span className="font-medium">{s.name}</span><span className="text-stone-500 capitalize">{s.role}</span>
            {s.email && <span className="text-stone-400">{s.email}</span>}
            <span className="ml-auto">{s.active === 1
              ? <button onClick={() => act({ action: "deactivateStaff", id: s.id })} className="px-2.5 py-1 border border-stone-300 rounded-md text-stone-500">Deactivate</button>
              : <span className="text-stone-400">inactive</span>}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-400 mt-2">PINs are stored hashed and are never shown anywhere — not here, not on any screen.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className="border border-stone-300 rounded-lg px-3 py-2" />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2">
          <option value="server">Server</option><option value="kitchen">Kitchen</option><option value="manager">Manager</option><option value="owner">Owner</option>
        </select>
        <input value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} placeholder="4–6 digit PIN" inputMode="numeric" className="border border-stone-300 rounded-lg px-3 py-2 w-36" />
        <button onClick={() => { act({ action: "addStaff", ...form }); setForm({ name: "", role: "server", pin: "" }); }} className="px-3 py-2 bg-stone-900 text-white rounded-lg">Add staff</button>
      </div>
    </div>
  );
}

function ScreensTab({ state, act }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>> }) {
  const [form, setForm] = useState({ name: "", role: "staff" });
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-4 max-w-2xl text-sm">
      <h2 className="font-medium mb-1">Screens</h2>
      <p className="text-stone-500 mb-3">Every display in the restaurant, in one list. To add one: create it here, then open <span className="font-medium">/pair</span> on the new device and enter the code shown.</p>
      <div className="grid gap-2">
        {state.screens.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-lg px-3 py-2">
            <span className="font-medium">{s.name}</span>
            <span className="text-stone-500 capitalize">{s.role}</span>
            <span className={s.status === "paired" ? "text-emerald-700" : "text-amber-700"}>{s.status === "paired" ? "Connected" : `Waiting — code ${s.code}`}</span>
            <button onClick={() => act({ action: "removeScreen", id: s.id })} className="ml-auto px-2.5 py-1 border border-stone-300 rounded-md text-stone-500">Remove</button>
          </div>
        ))}
        {state.screens.length === 0 && <p className="text-stone-500">No screens yet.</p>}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Screen name e.g. Bar tablet" className="border border-stone-300 rounded-lg px-3 py-2" />
        <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })} className="border border-stone-300 rounded-lg px-3 py-2">
          <option value="staff">Staff tablet</option><option value="kitchen">Kitchen</option><option value="pos">POS counter</option><option value="owner">Owner</option>
        </select>
        <button onClick={() => { act({ action: "addScreen", ...form }); setForm({ name: "", role: "staff" }); }} className="px-3 py-2 bg-stone-900 text-white rounded-lg">Add a screen</button>
      </div>
    </div>
  );
}
