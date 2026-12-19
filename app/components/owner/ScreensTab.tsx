"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { btnDark, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function ScreensTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState({ name: "", role: "staff" });
  return (
    <div className={`${cardCls} p-5 max-w-4xl text-sm`}>
      <h2 className="font-display text-base mb-1">Screens</h2>
      <p className="text-stone-500 mb-3">Every display in the restaurant, in one list. Staff PINs only work on a paired device — pairing is what makes a device trusted. To add one: create it here, then open <span className="font-medium">/pair</span> on the new device and enter the code shown. Revoking a device stops its PINs working immediately.</p>
      <div className="flex flex-wrap items-center gap-2 mb-4 border border-stone-100 rounded-xl px-3 py-2.5">
        <span className="text-stone-600">Using this browser right now?</span>
        <button onClick={() => act({ action: "pairThisDevice", name: "This device" })} className={`${btnDark} ml-auto`}>Pair this device</button>
      </div>
      <div className="grid gap-2 xl:grid-cols-2">
        {state.screens.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-xl px-3 py-2.5 min-w-0">
            <span className="font-medium truncate min-w-0">{s.name}</span>
            <span className="text-stone-500 capitalize shrink-0">{s.role}</span>
            <span className={`truncate min-w-0 ${s.status === "paired" ? "text-emerald-700" : s.status === "revoked" ? "text-red-700" : "text-amber-700"}`}>{s.status === "paired" ? "Connected" : s.status === "revoked" ? "Revoked" : `Waiting — code ${s.code}`}</span>
            {s.status === "paired" && <button onClick={() => ask({ title: `Revoke “${s.name}”?`, description: "Staff PINs will stop working on that device right away. It will need pairing again before anyone can sign in there.", label: "Revoke device", body: { action: "revokeScreen", id: s.id } })} className={`${btnSmOutline} ml-auto shrink-0`}>Revoke</button>}
            <button onClick={() => ask({ title: `Remove “${s.name}”?`, description: "This device will need a new pairing code before it can be used as a screen again.", label: "Remove screen", body: { action: "removeScreen", id: s.id } })} className={`${btnSmOutline} shrink-0 ${s.status === "paired" ? "" : "ml-auto"}`}>Remove</button>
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
