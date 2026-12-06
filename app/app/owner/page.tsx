"use client";
import { useCallback, useEffect, useState } from "react";
import { money, dollarsToCents, usePoll, btnDark, btnOutline, btnSmDark, btnSmOutline, cardCls, inputCls, sectionTitleCls, IconCheck, SkeletonRows, ConfirmDialog, notifySuccess } from "@/app/_ui";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

type ConfirmSpec = { title: string; description?: string; label: string; body: Record<string, unknown> };
type AskFn = (c: ConfirmSpec) => void;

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
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const ask: AskFn = (c) => setConfirm(c);

  const load = useCallback(async () => {
    const res = await fetch("/api/owner");
    if (res.status === 401 || res.status === 403) { setAuthed(false); return; }
    const data = await res.json().catch(() => null);
    if (data) { setState(data); setAuthed(true); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // The owner screen used to go stale until the owner's own next action —
  // sales and orders changed by staff/guests now refresh on a slow poll.
  usePoll(() => { if (authed) load(); }, 15000);

  const act = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/owner", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) setMsg(data.error ?? "That did not work"); else setMsg("");
    load();
    return data;
  };

  if (authed === null) return <main className="min-h-screen bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={3} /></div></main>;
  if (!authed) return <OwnerLogin onDone={() => { setAuthed(true); load(); }} />;
  if (!state) return <main className="min-h-screen bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={3} /></div></main>;
  const r = state.restaurant;
  const doneCount = SETUP_STEPS.filter(([k]) => state.setup[k]).length;

  return (
    <main className="min-h-screen bg-stone-50">
      <Tabs value={tab} onValueChange={setTab}>
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex flex-wrap items-center gap-2">
        <h1 className="font-display text-[22px] mr-1">{r.name} <span className="text-stone-400 text-lg">· Owner</span></h1>
        <TabsList className="overflow-x-auto no-scrollbar max-w-full" aria-label="Owner sections">
          {["dashboard", "menu", "tables", "settings", "staff", "screens", "setup"].map((t) => (
            <TabsTrigger key={t} value={t} className="shrink-0">{t === "tables" ? "Tables & QR" : t}</TabsTrigger>
          ))}
        </TabsList>
        <span className="ml-auto text-sm text-stone-500 tabular-nums">Setup: {doneCount} of 10 done</span>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}
      <div className="p-4 max-w-6xl mx-auto">
        <TabsContent value="dashboard">
          <div className="grid gap-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              {[["Sales today", money(state.report.salesCents)], ["Orders today", String(state.report.ordersToday)], ["Tips today", money(state.report.tipsCents)], ["Rewards issued", String(state.report.rewardsIssued)]].map(([k, v]) => (
                <div key={k} className={`${cardCls} p-4`}><div className={sectionTitleCls}>{k}</div><div className="text-[28px] leading-tight font-semibold mt-1.5 tabular-nums">{v}</div></div>
              ))}
            </div>
            <div className={`${cardCls} p-5 text-sm`}>
              <h2 className={`${sectionTitleCls} mb-2`}>Orders by type today</h2>
              {Object.entries(state.report.byKind).length === 0 && <p className="text-stone-500">No orders yet today.</p>}
              <div className="divide-y divide-stone-100">
                {Object.entries(state.report.byKind).map(([k, v]) => <div key={k} className="flex justify-between py-2"><span className="capitalize">{k.replace("web-", "Website ")}</span><span className="font-medium tabular-nums">{v}</span></div>)}
              </div>
            </div>
            <div className={`${cardCls} p-5 text-sm`}>
              <h2 className={`${sectionTitleCls} mb-2`}>Recent activity</h2>
              {state.audit.length === 0 && <p className="text-stone-500">Nothing yet.</p>}
              <div className="divide-y divide-stone-100">
                {state.audit.map((a) => <div key={a.id} className="flex gap-2 py-2 text-stone-600"><span className="font-medium text-stone-800">{a.actor}</span><span>{a.action}</span><span className="text-stone-400 truncate">{a.detail}</span></div>)}
              </div>
            </div>
          </div>
        </TabsContent>
        <TabsContent value="menu"><MenuTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="tables"><TablesTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="settings"><SettingsTab state={state} act={act} setMsg={setMsg} /></TabsContent>
        <TabsContent value="staff"><StaffTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="screens"><ScreensTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="setup">
          <div className={`${cardCls} p-5 max-w-2xl`}>
            <h2 className="font-display text-xl mb-1">Setup checklist</h2>
            <p className="text-sm text-stone-500 mb-4">Steps tick themselves off as you complete them. Payments and Go live are confirmed by you.</p>
            <div className="grid gap-2">
              {SETUP_STEPS.map(([key, label], i) => (
                <div key={key} className={`flex items-center gap-3 text-sm border rounded-xl px-3.5 py-3 ${state.setup[key] ? "border-emerald-200 bg-emerald-50/50" : "border-stone-200"}`}>
                  <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${state.setup[key] ? "bg-emerald-600 text-white" : "bg-stone-100 text-stone-400"}`}>{state.setup[key] ? <IconCheck className="w-3.5 h-3.5" /> : i + 1}</span>
                  <span className={state.setup[key] ? "font-medium" : "text-stone-600"}>{label}</span>
                  {MANUAL_STEPS.has(key) && !state.setup[key] && <button onClick={() => act({ action: "setupStep", step: key, done: true })} className={`${btnSmOutline} ml-auto`}>Confirm done</button>}
                </div>
              ))}
            </div>
          </div>
        </TabsContent>
      </div>
      </Tabs>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label ?? "Confirm"}
        danger
        onClose={() => setConfirm(null)}
        onConfirm={async () => { if (confirm) await act(confirm.body); setConfirm(null); }}
      />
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
    <main className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-6 sm:p-8 w-full max-w-sm animate-rise`}>
        <div className="w-10 h-10 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-lg mb-4">E</div>
        <h1 className="font-display text-2xl mb-1">Owner sign-in</h1>
        <p className="text-sm text-stone-500 mb-5">Use the owner email and password, or an owner/manager PIN.</p>
        <div className="grid gap-2.5">
          <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" className={inputCls} />
          <input value={password} onChange={(e) => setPassword(e.target.value)} type="password" placeholder="Password" className={inputCls} />
          <button onClick={() => submit({ email, password })} className={`${btnDark} min-h-12 text-base`}>Sign in</button>
          <div className="flex items-center gap-3 text-xs text-stone-400 my-1"><span className="flex-1 border-t border-stone-200" />or<span className="flex-1 border-t border-stone-200" /></div>
          <input value={pin} onChange={(e) => setPin(e.target.value)} inputMode="numeric" placeholder="PIN" className={`${inputCls} text-center tracking-[0.4em]`} />
          <button onClick={() => submit({ pin })} className={`${btnOutline} min-h-12`}>Sign in with PIN</button>
          {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2">{err}</p>}
        </div>
      </div>
    </main>
  );
}

function MenuTab({ state, act, ask }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>>; ask: AskFn }) {
  const [form, setForm] = useState({ name: "", description: "", price: "", categoryId: "", stationId: "", photoUrl: "", isAlcohol: false });
  const [newCat, setNewCat] = useState("");
  const [modForm, setModForm] = useState({ itemId: "", name: "", options: "" });
  const submitItem = async () => {
    await act({ action: "saveItem", item: { name: form.name, description: form.description, priceCents: dollarsToCents(form.price || "0"), categoryId: Number(form.categoryId), stationId: Number(form.stationId), photoUrl: form.photoUrl, isAlcohol: form.isAlcohol, allergens: [], tags: [] } });
    setForm({ name: "", description: "", price: "", categoryId: "", stationId: "", photoUrl: "", isAlcohol: false });
  };
  return (
    <div className="grid gap-4">
      {state.menu.map((c) => (
        <section key={c.id} className={`${cardCls} p-5`}>
          <div className="flex items-center gap-2 mb-3"><h2 className="font-display text-lg">{c.name}</h2>
            <button onClick={() => ask({ title: `Delete the “${c.name}” category?`, description: "The category and its place on the menu are removed. This cannot be undone here.", label: "Delete category", body: { action: "deleteCategory", id: c.id } })} className="text-xs text-stone-400 underline ml-auto">delete category</button></div>
          <div className="grid gap-2">
            {c.items.map((i) => (
              <div key={i.id} className="flex items-center gap-3 text-sm border border-stone-100 rounded-xl px-3 py-2.5 transition duration-150 hover:bg-stone-50">
                {i.photoUrl && <img src={i.photoUrl} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover shrink-0" />}
                <span className="font-medium">{i.name}</span><span className="text-stone-500 tabular-nums">{money(i.priceCents)}</span>
                {i.is86ed === 1 && <span className="text-red-700 text-xs font-semibold bg-red-50 px-2 py-0.5 rounded-full">sold out</span>}
                <span className="ml-auto flex items-center gap-3">
                  <span className="flex items-center gap-2 text-xs text-stone-500">
                    <Switch checked={i.is86ed === 1} onCheckedChange={() => act({ action: "toggle86", id: i.id })} aria-label={`Sold out: ${i.name}`} />
                    Sold out
                  </span>
                  <button onClick={() => ask({ title: `Remove “${i.name}”?`, description: "It disappears from the menu right away. Orders already placed keep their records.", label: "Remove item", body: { action: "deleteItem", id: i.id } })} className={btnSmOutline}>Remove</button>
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
      <section className={`${cardCls} p-5 text-sm`}>
        <h2 className="font-display text-lg mb-3">Add an item</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className={inputCls} />
          <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Price e.g. 12.50" className={inputCls} />
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" className={`${inputCls} sm:col-span-2`} />
          <input value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="Photo URL" className={`${inputCls} sm:col-span-2`} />
          <Select value={form.categoryId || undefined} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
            <SelectTrigger aria-label="Category"><SelectValue placeholder="Category…" /></SelectTrigger>
            <SelectContent>{state.menu.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={form.stationId || undefined} onValueChange={(v) => setForm({ ...form, stationId: v })}>
            <SelectTrigger aria-label="Kitchen station"><SelectValue placeholder="Kitchen station…" /></SelectTrigger>
            <SelectContent>{state.stations.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
          <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={form.isAlcohol} onCheckedChange={(v) => setForm({ ...form, isAlcohol: v })} aria-label="Alcohol" /> Alcohol (liquor tax applies)</label>
        </div>
        <button onClick={submitItem} className={`${btnDark} mt-3`}>Add item</button>
        <div className="flex gap-2 mt-4">
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" className={`${inputCls} flex-1`} />
          <button onClick={() => { act({ action: "addCategory", name: newCat }); setNewCat(""); }} className={btnOutline}>Add category</button>
        </div>
        <div className="mt-4 border-t border-stone-100 pt-3">
          <div className="font-medium mb-1">Add modifier group to an item</div>
          <div className="grid sm:grid-cols-3 gap-2">
            <Select value={modForm.itemId || undefined} onValueChange={(v) => setModForm({ ...modForm, itemId: v })}>
              <SelectTrigger aria-label="Item for modifier group"><SelectValue placeholder="Item…" /></SelectTrigger>
              <SelectContent>{state.menu.flatMap((c) => c.items).map((i) => <SelectItem key={i.id} value={String(i.id)}>{i.name}</SelectItem>)}</SelectContent>
            </Select>
            <input value={modForm.name} onChange={(e) => setModForm({ ...modForm, name: e.target.value })} placeholder="Group name e.g. Size" className={inputCls} />
            <input value={modForm.options} onChange={(e) => setModForm({ ...modForm, options: e.target.value })} placeholder="Options: Small:0, Large:300" className={inputCls} />
          </div>
          <button onClick={() => {
            const options = modForm.options.split(",").map((s) => { const [n, p] = s.split(":"); return { name: (n ?? "").trim(), priceDeltaCents: Number(p ?? 0) }; }).filter((o) => o.name);
            act({ action: "addModifierGroup", itemId: Number(modForm.itemId), name: modForm.name, options, maxPicks: 1 });
            setModForm({ itemId: "", name: "", options: "" });
          }} className={`${btnOutline} mt-2`}>Add modifier group</button>
        </div>
      </section>
    </div>
  );
}

function TablesTab({ state, act, ask }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>>; ask: AskFn }) {
  const [form, setForm] = useState({ label: "", seats: "4", section: "Dining room" });
  const base = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="grid gap-4">
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center mb-3"><h2 className="font-display text-lg">Tables</h2>
          <a href="/owner/qr-print" target="_blank" className={`${btnSmOutline} ml-auto`}>Print QR stands sheet</a></div>
        <div className="grid gap-2 text-sm">
          {state.tables.filter((t) => t.active === 1).map((t) => (
            <div key={t.id} className="flex flex-wrap items-center gap-2 border border-stone-100 rounded-xl px-3 py-2.5">
              <span className="font-medium">Table {t.label}</span><span className="text-stone-500">{t.section} · {t.seats} seats</span>
              <a href={`/t/${t.qrToken}`} target="_blank" className="text-stone-600 underline break-all">{base}/t/{t.qrToken}</a>
              <span className="ml-auto flex gap-2">
                <button onClick={() => ask({ title: `Replace the QR code for Table ${t.label}?`, description: "The old printed code stops working right away. Only do this for a lost or damaged stand, and print the new code before service.", label: "Replace QR code", body: { action: "rotateToken", id: t.id } })} className={btnSmOutline}>Replace QR code</button>
                <button onClick={() => ask({ title: `Remove Table ${t.label}?`, description: "Its QR code stops working. Past sessions and bills stay in the records.", label: "Remove table", body: { action: "deleteTable", id: t.id } })} className={btnSmOutline}>Remove</button>
              </span>
            </div>
          ))}
        </div>
        <div className="flex flex-wrap gap-2 mt-3 text-sm">
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label e.g. 9" className={`${inputCls} !w-28`} />
          <input value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} placeholder="Seats" inputMode="numeric" className={`${inputCls} !w-24`} />
          <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="Section" className={inputCls} />
          <button onClick={() => { act({ action: "addTable", label: form.label, seats: Number(form.seats), section: form.section }); setForm({ label: "", seats: "4", section: "Dining room" }); }} className={btnDark}>Add table</button>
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
        providers: { drive: { on: d.driveOn, feeCents: dollarsToCents(d.driveFee || "8.50") }, uber: { on: d.uberOn }, skip: { on: d.skipOn, feeCents: dollarsToCents(d.skipFee || "7.95") } },
        routingMode: d.routingMode, feePayer: d.feePayer, radiusKm: Number(d.radiusKm), prepPaddingMin: Number(d.prepPaddingMin),
      },
      split: { allowed: splitAllowed },
    });
    setMsg("");
    notifySuccess("Settings saved.", "settings-saved");
  };
  const inp = inputCls;
  return (
    <div className="grid gap-4 max-w-3xl text-sm">
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Business & branding</h2>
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
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Tax (Saskatchewan defaults)</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>GST (basis points)<input value={f.gstBps} onChange={(e) => setF({ ...f, gstBps: e.target.value })} className={inp} /></label>
          <label>PST (basis points)<input value={f.pstBps} onChange={(e) => setF({ ...f, pstBps: e.target.value })} className={inp} /></label>
          <label>Liquor tax (basis points)<input value={f.liquorBps} onChange={(e) => setF({ ...f, liquorBps: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">500 = 5%. Tips are calculated on the pre-tax subtotal.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Ordering perimeter</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>Centre latitude<input value={f.perimeterLat} onChange={(e) => setF({ ...f, perimeterLat: e.target.value })} className={inp} /></label>
          <label>Centre longitude<input value={f.perimeterLng} onChange={(e) => setF({ ...f, perimeterLng: e.target.value })} className={inp} /></label>
          <label>Radius (metres)<input value={f.perimeterRadiusM} onChange={(e) => setF({ ...f, perimeterRadiusM: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">Only ever a flag on an order for staff to check — it never blocks a guest.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Bill splitting</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={splitAllowed} onCheckedChange={setSplitAllowed} aria-label="Allow guests to split the bill" /> Allow guests to split the bill</label>
        <p className="text-xs text-stone-400 mt-1">Card payments cost 2.9% + 30¢ each. Splitting a $120 bill four ways costs about 90¢ more in fixed fees than one payment; eight ways, about $2.10 more. Turn this off to keep one payment per table.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Delivery (website orders)</h2>
        <p className="text-xs text-stone-400 mb-2">Courier quotes are simulated in this phase — no live DoorDash, Uber or Skip account is connected.</p>
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.driveOn} onCheckedChange={(v) => setD({ ...d, driveOn: v })} aria-label="DoorDash Drive on or off" /><span>DoorDash Drive — flat fee $</span><input value={d.driveFee} onChange={(e) => setD({ ...d, driveFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 py-1.5 w-20 text-base" /><span>per delivery</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.uberOn} onCheckedChange={(v) => setD({ ...d, uberOn: v })} aria-label="Uber Direct on or off" /><span>Uber Direct — priced by distance</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.skipOn} onCheckedChange={(v) => setD({ ...d, skipOn: v })} aria-label="SkipGo on or off" /><span>SkipGo — flat fee $</span><input value={d.skipFee} onChange={(e) => setD({ ...d, skipFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 py-1.5 w-20 text-base" /><span>per delivery</span></div>
          <div className="grid grid-cols-3 gap-2 mt-1">
            <label>Choose courier by
              <Select value={d.routingMode} onValueChange={(v) => setD({ ...d, routingMode: v })}>
                <SelectTrigger aria-label="Choose courier by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cheapest">Lowest fee</SelectItem><SelectItem value="fastest">Fastest</SelectItem><SelectItem value="preferred">Preferred provider</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Delivery fee paid by
              <Select value={d.feePayer} onValueChange={(v) => setD({ ...d, feePayer: v })}>
                <SelectTrigger aria-label="Delivery fee paid by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="guest">Guest</SelectItem><SelectItem value="split">Split</SelectItem><SelectItem value="restaurant">Restaurant</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Radius (km)<input value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} className={inp} /></label>
          </div>
        </div>
      </section>
      <button onClick={save} className={`${btnDark} min-h-12 px-6 justify-self-start`}>Save settings</button>
    </div>
  );
}

function StaffTab({ state, act, ask }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>>; ask: AskFn }) {
  const [form, setForm] = useState({ name: "", role: "server", pin: "" });
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-4 max-w-2xl text-sm">
      <h2 className="font-display text-lg mb-3">Staff & PINs</h2>
      <div className="grid gap-2">
        {state.staff.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-xl px-3 py-2.5">
            <span className="font-medium">{s.name}</span><span className="text-stone-500 capitalize">{s.role}</span>
            {s.email && <span className="text-stone-400">{s.email}</span>}
            <span className="ml-auto">{s.active === 1
              ? <button onClick={() => ask({ title: `Deactivate ${s.name}?`, description: "They will no longer be able to sign in with their PIN. Their past work stays in the records.", label: "Deactivate", body: { action: "deactivateStaff", id: s.id } })} className={btnSmOutline}>Deactivate</button>
              : <span className="text-stone-400">inactive</span>}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-400 mt-2">PINs are stored hashed and are never shown anywhere — not here, not on any screen.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" className={inputCls} />
        <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
          <SelectTrigger aria-label="Staff role" className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="server">Server</SelectItem><SelectItem value="kitchen">Kitchen</SelectItem><SelectItem value="manager">Manager</SelectItem><SelectItem value="owner">Owner</SelectItem>
          </SelectContent>
        </Select>
        <input value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} placeholder="4–6 digit PIN" inputMode="numeric" className={`${inputCls} !w-36`} />
        <button onClick={() => { act({ action: "addStaff", ...form }); setForm({ name: "", role: "server", pin: "" }); }} className={btnDark}>Add staff</button>
      </div>
    </div>
  );
}

function ScreensTab({ state, act, ask }: { state: OwnerState; act: (b: Record<string, unknown>) => Promise<Record<string, unknown>>; ask: AskFn }) {
  const [form, setForm] = useState({ name: "", role: "staff" });
  return (
    <div className={`${cardCls} p-5 max-w-2xl text-sm`}>
      <h2 className="font-display text-lg mb-1">Screens</h2>
      <p className="text-stone-500 mb-3">Every display in the restaurant, in one list. To add one: create it here, then open <span className="font-medium">/pair</span> on the new device and enter the code shown.</p>
      <div className="grid gap-2">
        {state.screens.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-xl px-3 py-2.5">
            <span className="font-medium">{s.name}</span>
            <span className="text-stone-500 capitalize">{s.role}</span>
            <span className={s.status === "paired" ? "text-emerald-700" : "text-amber-700"}>{s.status === "paired" ? "Connected" : `Waiting — code ${s.code}`}</span>
            <button onClick={() => ask({ title: `Remove “${s.name}”?`, description: "This device will need a new pairing code before it can be used as a screen again.", label: "Remove screen", body: { action: "removeScreen", id: s.id } })} className={`${btnSmOutline} ml-auto`}>Remove</button>
          </div>
        ))}
        {state.screens.length === 0 && <p className="text-stone-500">No screens yet.</p>}
      </div>
      <div className="flex flex-wrap gap-2 mt-3">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Screen name e.g. Bar tablet" className={inputCls} />
        <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
          <SelectTrigger aria-label="Screen role" className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="staff">Staff tablet</SelectItem><SelectItem value="kitchen">Kitchen</SelectItem><SelectItem value="pos">POS counter</SelectItem><SelectItem value="owner">Owner</SelectItem>
          </SelectContent>
        </Select>
        <button onClick={() => { act({ action: "addScreen", ...form }); setForm({ name: "", role: "staff" }); }} className={btnDark}>Add a screen</button>
      </div>
    </div>
  );
}
