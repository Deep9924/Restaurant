"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { btnDark, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function ScreensTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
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
