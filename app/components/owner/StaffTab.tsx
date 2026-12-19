"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { btnDark, btnSmOutline, inputCls } from "@/components/shared/primitives";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function StaffTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState({ name: "", role: "server", pin: "" });
  return (
    <div className="bg-white border border-stone-200 rounded-xl p-4 lg:p-5 max-w-4xl text-sm min-w-0">
      <h2 className="font-display text-base mb-3">Staff & PINs</h2>
      <div className="grid gap-2 xl:grid-cols-2">
        {state.staff.map((s) => (
          <div key={s.id} className="flex items-center gap-2 border border-stone-100 rounded-xl px-3 py-2.5 min-w-0">
            <span className="font-medium shrink-0">{s.name}</span><span className="text-stone-500 capitalize shrink-0">{s.role}</span>
            {s.email && <span className="text-stone-400 truncate min-w-0">{s.email}</span>}
            <span className="ml-auto">{s.active === 1
              ? <button onClick={() => ask({ title: `Deactivate ${s.name}?`, description: "They will no longer be able to sign in with their PIN. Their past work stays in the records.", label: "Deactivate", body: { action: "deactivateStaff", id: s.id } })} className={btnSmOutline}>Deactivate</button>
              : <span className="text-stone-400">inactive</span>}</span>
          </div>
        ))}
      </div>
      <p className="text-xs text-stone-400 mt-2">PINs are stored hashed and are never shown anywhere — not here, not on any screen.</p>
      <div className="flex flex-wrap gap-2 mt-3">
        <input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="Name" aria-label="Staff name" className={inputCls} />
        <Select value={form.role} onValueChange={(v) => setForm({ ...form, role: v })}>
          <SelectTrigger aria-label="Staff role" className="sm:w-44"><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="server">Server</SelectItem><SelectItem value="kitchen">Kitchen</SelectItem><SelectItem value="manager">Manager</SelectItem><SelectItem value="owner">Owner</SelectItem>
          </SelectContent>
        </Select>
        <input value={form.pin} onChange={(e) => setForm({ ...form, pin: e.target.value })} placeholder="4–6 digit PIN" aria-label="New staff PIN" inputMode="numeric" className={`${inputCls} !w-36`} />
        <button onClick={() => { act({ action: "addStaff", ...form }); setForm({ name: "", role: "server", pin: "" }); }} className={btnDark}>Add staff</button>
      </div>
    </div>
  );
}
