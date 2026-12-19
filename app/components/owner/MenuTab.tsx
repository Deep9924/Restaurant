"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dollarsToCents, money } from "@/components/shared/format";
import { btnDark, btnOutline, btnSmDark, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";
import type { AskFn, MenuItem, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

type ItemForm = { name: string; description: string; price: string; categoryId: string; stationId: string; photoUrl: string; isAlcohol: boolean; isChefSpecial: boolean; newUntilDate: string };
const EMPTY_FORM: ItemForm = { name: "", description: "", price: "", categoryId: "", stationId: "", photoUrl: "", isAlcohol: false, isChefSpecial: false, newUntilDate: "" };
const toDateStr = (ts: number) => { const d = new Date(ts); const pad = (n: number) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
/** "New until Dec 20" includes Dec 20 — store the end of that local day. */
const untilTs = (date: string) => (date ? new Date(`${date}T23:59:59`).getTime() : null);

export function MenuTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState<ItemForm>(EMPTY_FORM);
  const [editingId, setEditingId] = useState<number | null>(null);
  const [priceEdit, setPriceEdit] = useState<{ id: number; value: string } | null>(null);
  const [newCat, setNewCat] = useState("");
  const [modForm, setModForm] = useState({ itemId: "", name: "", options: "" });

  const allItems = state.menu.flatMap((c) => c.items);
  /** Save an existing item with some fields changed and EVERYTHING else
      preserved (allergens, tags, spice, sold-out state, modifiers live
      server-side and are untouched). */
  const saveExisting = async (item: MenuItem, overrides: Partial<{ name: string; description: string; priceCents: number; photoUrl: string; categoryId: number; stationId: number; isAlcohol: boolean; isChefSpecial: boolean; newUntil: number | null }>) => {
    await act({
      action: "saveItem",
      item: {
        id: item.id, name: item.name, description: item.description, priceCents: item.priceCents,
        categoryId: item.categoryId, stationId: item.stationId, photoUrl: item.photoUrl,
        isAlcohol: item.isAlcohol === 1, is86ed: item.is86ed === 1,
        isChefSpecial: item.isChefSpecial === 1, newUntil: item.newUntil ?? null,
        allergens: item.allergens, tags: item.tags, spiceLevel: item.spiceLevel,
        ...overrides,
      },
    });
  };
  const startEdit = (item: MenuItem) => {
    setEditingId(item.id);
    setForm({
      name: item.name, description: item.description, price: (item.priceCents / 100).toFixed(2),
      categoryId: String(item.categoryId ?? ""), stationId: String(item.stationId ?? ""),
      photoUrl: item.photoUrl, isAlcohol: item.isAlcohol === 1, isChefSpecial: item.isChefSpecial === 1,
      newUntilDate: item.newUntil ? toDateStr(item.newUntil) : "",
    });
  };
  const cancelEdit = () => { setEditingId(null); setForm(EMPTY_FORM); };
  const submitItem = async () => {
    if (editingId) {
      const item = allItems.find((i) => i.id === editingId);
      if (item) {
        await saveExisting(item, {
          name: form.name, description: form.description, priceCents: dollarsToCents(form.price || "0"),
          photoUrl: form.photoUrl, categoryId: Number(form.categoryId), stationId: Number(form.stationId),
          isAlcohol: form.isAlcohol, isChefSpecial: form.isChefSpecial, newUntil: untilTs(form.newUntilDate),
        });
      }
      cancelEdit();
      return;
    }
    await act({ action: "saveItem", item: { name: form.name, description: form.description, priceCents: dollarsToCents(form.price || "0"), categoryId: Number(form.categoryId), stationId: Number(form.stationId), photoUrl: form.photoUrl, isAlcohol: form.isAlcohol, isChefSpecial: form.isChefSpecial, newUntil: untilTs(form.newUntilDate), allergens: [], tags: [] } });
    setForm(EMPTY_FORM);
  };
  const submitPrice = async (item: MenuItem) => {
    if (!priceEdit) return;
    await saveExisting(item, { priceCents: dollarsToCents(priceEdit.value || "0") });
    setPriceEdit(null);
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2 items-start">
      {state.menu.map((c) => (
        <section key={c.id} className={`${cardCls} p-5`}>
          <div className="flex items-center gap-2 mb-3"><h2 className="font-display text-base">{c.name}</h2>
            <button onClick={() => ask({ title: `Delete the “${c.name}” category?`, description: "The category and its place on the menu are removed. This cannot be undone here.", label: "Delete category", body: { action: "deleteCategory", id: c.id } })} className="text-xs text-stone-400 underline ml-auto min-h-11 px-2 -my-2.5 inline-flex items-center">delete category</button></div>
          <div className="grid gap-2">
            {c.items.map((i) => (
              <div key={i.id} className="flex flex-wrap items-center gap-3 text-sm border border-stone-100 rounded-xl px-3 py-2.5 transition duration-150 hover:bg-stone-50 min-w-0">
                {i.photoUrl && <img src={i.photoUrl} alt="" loading="lazy" className="w-11 h-11 rounded-lg object-cover shrink-0" />}
                <span className="font-medium min-w-0 flex-1 truncate">{i.name}</span>
                {priceEdit?.id === i.id ? (
                  <span className="flex items-center gap-1.5">
                    <input autoFocus value={priceEdit.value} onChange={(e) => setPriceEdit({ id: i.id, value: e.target.value })}
                      onKeyDown={(e) => { if (e.key === "Enter") submitPrice(i); if (e.key === "Escape") setPriceEdit(null); }}
                      inputMode="decimal" aria-label={`Price for ${i.name}`}
                      className="w-24 min-h-11 border border-stone-300 rounded-lg px-2.5 text-base tabular-nums outline-none focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" />
                    <button onClick={() => submitPrice(i)} className={btnSmDark}>Save</button>
                    <button onClick={() => setPriceEdit(null)} className={btnSmOutline}>Cancel</button>
                  </span>
                ) : (
                  <button onClick={() => setPriceEdit({ id: i.id, value: (i.priceCents / 100).toFixed(2) })}
                    className="tabular-nums text-stone-600 underline decoration-dotted decoration-stone-300 underline-offset-4 px-2 min-h-11 inline-flex items-center rounded-md transition active:bg-stone-100"
                    aria-label={`Edit price of ${i.name}`} title="Tap to edit price">
                    {money(i.priceCents)}
                  </button>
                )}
                {i.is86ed === 1 && <span className="text-red-700 text-xs font-semibold bg-red-50 px-2 py-0.5 rounded-full shrink-0">sold out</span>}
                {i.isChefSpecial === 1 && <span className="text-amber-800 text-xs font-semibold bg-amber-50 ring-1 ring-amber-500/40 px-2 py-0.5 rounded-full shrink-0">Chef&apos;s special</span>}
                {i.isNew && <span className="text-emerald-700 text-xs font-semibold bg-emerald-50 ring-1 ring-emerald-600/25 px-2 py-0.5 rounded-full shrink-0">New</span>}
                <span className="ml-auto flex items-center gap-3 shrink-0">
                  <label className="flex items-center gap-2 text-xs text-stone-500 min-h-11 cursor-pointer">
                    <Switch checked={i.is86ed === 1} onCheckedChange={() => act({ action: "toggle86", id: i.id })} aria-label={`Sold out: ${i.name}`} />
                    Sold out
                  </label>
                  <button onClick={() => startEdit(i)} className={btnSmOutline}>Edit</button>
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
      <section className={`${cardCls} p-5 text-sm xl:col-span-2`}>
        <h2 className="font-display text-base mb-3">{editingId ? `Edit item — ${form.name}` : "Add an item"}</h2>
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-2">
          <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" aria-label="Item name" className={inputCls} />
          <input value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} placeholder="Price e.g. 12.50" aria-label="Price in dollars" inputMode="decimal" className={inputCls} />
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} placeholder="Description" aria-label="Description" className={`${inputCls} sm:col-span-2 lg:col-span-2`} />
          <input value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} placeholder="Photo URL" aria-label="Photo URL" className={`${inputCls} sm:col-span-2`} />
          <Select value={form.categoryId || undefined} onValueChange={(v) => setForm({ ...form, categoryId: v })}>
            <SelectTrigger aria-label="Category"><SelectValue placeholder="Category…" /></SelectTrigger>
            <SelectContent>{state.menu.map((c) => <SelectItem key={c.id} value={String(c.id)}>{c.name}</SelectItem>)}</SelectContent>
          </Select>
          <Select value={form.stationId || undefined} onValueChange={(v) => setForm({ ...form, stationId: v })}>
            <SelectTrigger aria-label="Kitchen station"><SelectValue placeholder="Kitchen station…" /></SelectTrigger>
            <SelectContent>{state.stations.map((s) => <SelectItem key={s.id} value={String(s.id)}>{s.name}</SelectItem>)}</SelectContent>
          </Select>
          <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={form.isAlcohol} onCheckedChange={(v) => setForm({ ...form, isAlcohol: v })} aria-label="Alcohol" /> Alcohol (liquor tax applies)</label>
          <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={form.isChefSpecial} onCheckedChange={(v) => setForm({ ...form, isChefSpecial: v })} aria-label="Chef's special" /> Chef&apos;s special</label>
          <label className="flex gap-2.5 items-center">New until
            <input type="date" value={form.newUntilDate} onChange={(e) => setForm({ ...form, newUntilDate: e.target.value })} aria-label="New until date" className="min-h-11 border border-stone-300 rounded-xl px-3 bg-white text-base" />
          </label>
        </div>
        <div className="flex gap-2 mt-3">
          <button onClick={submitItem} className={btnDark}>{editingId ? "Save changes" : "Add item"}</button>
          {editingId && <button onClick={cancelEdit} className={btnOutline}>Cancel editing</button>}
        </div>
        <div className="flex gap-2 mt-4">
          <input value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category name" aria-label="New category name" className={`${inputCls} flex-1`} />
          <button onClick={() => { act({ action: "addCategory", name: newCat }); setNewCat(""); }} className={btnOutline}>Add category</button>
        </div>
        <div className="mt-4 border-t border-stone-100 pt-3">
          <div className="font-medium mb-1">Add modifier group to an item</div>
          <div className="grid sm:grid-cols-3 gap-2">
            <Select value={modForm.itemId || undefined} onValueChange={(v) => setModForm({ ...modForm, itemId: v })}>
              <SelectTrigger aria-label="Item for modifier group"><SelectValue placeholder="Item…" /></SelectTrigger>
              <SelectContent>{state.menu.flatMap((c) => c.items).map((i) => <SelectItem key={i.id} value={String(i.id)}>{i.name}</SelectItem>)}</SelectContent>
            </Select>
            <input value={modForm.name} onChange={(e) => setModForm({ ...modForm, name: e.target.value })} placeholder="Group name e.g. Size" aria-label="Option group name" className={inputCls} />
            <input value={modForm.options} onChange={(e) => setModForm({ ...modForm, options: e.target.value })} placeholder="Options: Small:0, Large:300" aria-label="Options with price differences in cents" className={inputCls} />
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
