"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dollarsToCents, money } from "@/components/shared/format";
import { btnDark, btnOutline, btnSmOutline, cardCls, inputCls, labelCls } from "@/components/shared/primitives";
import type { AskFn, MenuPromotion, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

const DAY_LABELS: { d: number; label: string }[] = [
  { d: 1, label: "Mon" }, { d: 2, label: "Tue" }, { d: 3, label: "Wed" }, { d: 4, label: "Thu" },
  { d: 5, label: "Fri" }, { d: 6, label: "Sat" }, { d: 0, label: "Sun" },
];
const minToTime = (m: number | null) => (m === null ? "" : `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`);
const timeToMin = (t: string) => { if (!t) return null; const [h, m] = t.split(":").map(Number); return h * 60 + m; };

type PromoForm = {
  name: string; targetType: string; itemId: string; categoryId: string;
  kind: string; value: string; days: number[];
  startDate: string; endDate: string; startTime: string; endTime: string; active: boolean;
};
const EMPTY: PromoForm = { name: "", targetType: "item", itemId: "", categoryId: "", kind: "price", value: "", days: [], startDate: "", endDate: "", startTime: "", endTime: "", active: true };

function scheduleSummary(p: MenuPromotion): string {
  const parts: string[] = [];
  if (p.days.length) parts.push(DAY_LABELS.filter((d) => p.days.includes(d.d)).map((d) => d.label).join(" "));
  if (p.startDate || p.endDate) parts.push(`${p.startDate || "…"} to ${p.endDate || "…"}`);
  if (p.startMin !== null && p.endMin !== null) parts.push(`${minToTime(p.startMin)}–${minToTime(p.endMin)}`);
  return parts.length ? parts.join(" · ") : "Always on";
}

export function PromotionsTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState<PromoForm>(EMPTY);
  const [editingId, setEditingId] = useState<number | null>(null);
  const promos = state.menuPromotions ?? [];
  const allItems = state.menu.flatMap((c) => c.items);
  const itemName = (id: number | null) => allItems.find((i) => i.id === id)?.name ?? "a dish";
  const catName = (id: number | null) => state.menu.find((c) => c.id === id)?.name ?? "a category";

  const startEdit = (p: MenuPromotion) => {
    setEditingId(p.id);
    setForm({
      name: p.name, targetType: p.targetType, itemId: p.itemId ? String(p.itemId) : "", categoryId: p.categoryId ? String(p.categoryId) : "",
      kind: p.kind, value: p.kind === "price" ? (p.value / 100).toFixed(2) : String(p.value), days: p.days,
      startDate: p.startDate, endDate: p.endDate, startTime: minToTime(p.startMin), endTime: minToTime(p.endMin), active: p.active === 1,
    });
  };
  const cancel = () => { setEditingId(null); setForm(EMPTY); };
  const submit = async () => {
    await act({
      action: "savePromotion",
      promotion: {
        ...(editingId ? { id: editingId } : {}),
        name: form.name, targetType: form.targetType,
        itemId: form.targetType === "item" ? Number(form.itemId) : null,
        categoryId: form.targetType === "category" ? Number(form.categoryId) : null,
        kind: form.kind, value: form.kind === "price" ? dollarsToCents(form.value || "0") : Number(form.value),
        days: form.days, startDate: form.startDate, endDate: form.endDate,
        startMin: timeToMin(form.startTime), endMin: timeToMin(form.endTime), active: form.active,
      },
    });
    cancel();
  };
  const toggleDay = (d: number) => setForm((f) => ({ ...f, days: f.days.includes(d) ? f.days.filter((x) => x !== d) : [...f.days, d] }));

  return (
    <div className="grid gap-4">
      <section className={`${cardCls} p-5 text-sm`}>
        <h2 className="font-display text-base mb-1">Promotions</h2>
        <p className="text-stone-500 mb-3">Scheduled specials, in your restaurant&apos;s local time. A promotion discounts the dish price in the cart automatically while it is live — no schedule means always on until you turn it off. If two promotions hit the same dish, the guest gets the lower price; promotions never stack.</p>
        <div className="grid gap-2">
          {promos.map((p) => (
            <div key={p.id} className="flex flex-wrap items-center gap-2.5 border border-stone-100 rounded-xl px-3 py-2.5">
              <span className="font-medium">{p.name}</span>
              <span className="text-stone-500">{p.targetType === "item" ? itemName(p.itemId) : `All of ${catName(p.categoryId)}`} — {p.kind === "price" ? `${money(p.value)} special price` : `${p.value}% off`}</span>
              <span className="text-stone-400">{scheduleSummary(p)}</span>
              {p.active === 1
                ? <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${p.liveNow ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/25" : "bg-stone-100 text-stone-500"}`}>{p.liveNow ? "Live now" : "Scheduled"}</span>
                : <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-stone-100 text-stone-500">Off</span>}
              <span className="ml-auto flex gap-2">
                <button onClick={() => startEdit(p)} className={btnSmOutline}>Edit</button>
                <button onClick={() => ask({ title: `Delete “${p.name}”?`, description: "The promotion is removed and its discount stops applying right away.", label: "Delete promotion", body: { action: "deletePromotion", id: p.id } })} className={btnSmOutline}>Delete</button>
              </span>
            </div>
          ))}
          {promos.length === 0 && <p className="text-stone-500">No promotions yet — create the first one below.</p>}
        </div>
      </section>

      <section className={`${cardCls} p-5 text-sm`}>
        <h2 className="font-display text-base mb-3">{editingId ? `Edit promotion — ${form.name}` : "New promotion"}</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name e.g. Wing Mondays" aria-label="Promotion name" className={inputCls} />
          <Select value={form.targetType} onValueChange={(v) => setForm({ ...form, targetType: v })}>
            <SelectTrigger aria-label="Promotion target"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="item">One dish</SelectItem><SelectItem value="category">A whole category</SelectItem></SelectContent>
          </Select>
          {form.targetType === "item" ? (
            <Select value={form.itemId || undefined} onValueChange={(v) => setForm({ ...form, itemId: v })}>
              <SelectTrigger aria-label="Dish"><SelectValue placeholder="Dish…" /></SelectTrigger>
              <SelectContent>{allItems.map((i) => <SelectItem key={i.id} value={String(i.id)}>{i.name}</SelectItem>)}</SelectContent>
            </Select>
          ) : (
            <Select value={form.categoryId || undefined} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
              <SelectTrigger aria-label="Category"><SelectValue placeholder="Category…" /></SelectTrigger>
              <SelectContent>{state.menu.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
            </Select>
          )}
          <Select value={form.kind} onValueChange={(v) => setForm({ ...form, kind: v })}>
            <SelectTrigger aria-label="Discount kind"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="price">Special price</SelectItem><SelectItem value="percent">Percent off</SelectItem></SelectContent>
          </Select>
          <input value={form.value} onChange={(e) => setForm({ ...form, value: e.target.value })} inputMode="decimal"
            placeholder={form.kind === "price" ? "Special price e.g. 15.00" : "Percent off e.g. 20"} aria-label="Promotion value" className={inputCls} />
        </div>

        <div className="mt-4">
          <span className={labelCls}>Days of the week (none picked = every day)</span>
          <div className="flex flex-wrap gap-1.5">
            {DAY_LABELS.map(({ d, label }) => (
              <button key={d} type="button" onClick={() => toggleDay(d)} aria-pressed={form.days.includes(d)}
                className={`min-h-11 px-3.5 rounded-xl text-sm font-medium border transition ${form.days.includes(d) ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-600 border-stone-300"}`}>{label}</button>
            ))}
          </div>
        </div>

        <div className="grid sm:grid-cols-2 gap-2 mt-4">
          <label className="block"><span className={labelCls}>From date (optional)</span>
            <input type="date" value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} aria-label="Start date" className={inputCls} /></label>
          <label className="block"><span className={labelCls}>To date (optional)</span>
            <input type="date" value={form.endDate} onChange={(e) => setForm({ ...form, endDate: e.target.value })} aria-label="End date" className={inputCls} /></label>
          <label className="block"><span className={labelCls}>From time (optional)</span>
            <input type="time" value={form.startTime} onChange={(e) => setForm({ ...form, startTime: e.target.value })} aria-label="Start time" className={inputCls} /></label>
          <label className="block"><span className={labelCls}>To time (optional)</span>
            <input type="time" value={form.endTime} onChange={(e) => setForm({ ...form, endTime: e.target.value })} aria-label="End time" className={inputCls} /></label>
        </div>

        <div className="flex flex-wrap items-center gap-3 mt-4">
          <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={form.active} onCheckedChange={(v) => setForm({ ...form, active: v })} aria-label="Promotion on or off" /> On</label>
          <button onClick={submit} className={btnDark}>{editingId ? "Save changes" : "Create promotion"}</button>
          {editingId && <button onClick={cancel} className={btnOutline}>Cancel editing</button>}
        </div>
      </section>
    </div>
  );
}
