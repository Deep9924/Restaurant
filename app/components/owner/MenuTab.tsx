"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dollarsToCents, money } from "@/components/shared/format";
import { btnDark, btnOutline, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function MenuTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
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
