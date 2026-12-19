"use client";
import { useState } from "react";
import { btnDark, btnSmOutline, cardCls, inputCls } from "@/components/shared/primitives";
import { FloorPlanEditor } from "@/components/owner/FloorPlanEditor";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function TablesTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState({ label: "", seats: "4", section: "Dining room" });
  const base = typeof window !== "undefined" ? window.location.origin : "";
  return (
    <div className="grid gap-4">
      <div className={`${cardCls} p-5`}>
        <div className="flex items-center mb-3"><h2 className="font-display text-base">Tables</h2>
          <a href="/owner/qr-print" target="_blank" className={`${btnSmOutline} ml-auto`}>Print QR stands sheet</a></div>
        <div className="grid gap-2 text-sm xl:grid-cols-2">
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
          <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label e.g. 9" aria-label="Table label" className={`${inputCls} !w-28`} />
          <input value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} placeholder="Seats" aria-label="Seats" inputMode="numeric" className={`${inputCls} !w-24`} />
          <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="Section" aria-label="Section" className={inputCls} />
          <button onClick={() => { act({ action: "addTable", label: form.label, seats: Number(form.seats), section: form.section }); setForm({ label: "", seats: "4", section: "Dining room" }); }} className={btnDark}>Add table</button>
        </div>
        <p className="text-xs text-stone-400 mt-2">QR codes are printed once and stay the same. “Replace QR code” is only for a lost or damaged stand — the old code stops working.</p>
      </div>
      <FloorPlanEditor state={state} act={act} />
    </div>
  );
}
