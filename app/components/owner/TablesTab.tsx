"use client";
import { useMemo, useState } from "react";
import { Copy, ExternalLink, MoreHorizontal, Printer, QrCode, Search, Trash2 } from "lucide-react";
import { btnDark, btnSmOutline, cardCls, inputCls, sectionTitleCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import { FloorPlanEditor } from "@/components/owner/FloorPlanEditor";
import type { AskFn, OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function TablesTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: AskFn }) {
  const [form, setForm] = useState({ label: "", seats: "4", section: "Dining room" });
  const [query, setQuery] = useState("");
  const [section, setSection] = useState("all");
  const [menuId, setMenuId] = useState<number | null>(null);
  const base = typeof window !== "undefined" ? window.location.origin : "";
  const tables = state.tables.filter((t) => t.active === 1);
  const sections = useMemo(() => [...new Set(tables.map((t) => t.section))].sort(), [tables]);
  const filtered = tables.filter((t) => {
    const matchesQuery = !query.trim() || `${t.label} ${t.section} ${t.seats}`.toLowerCase().includes(query.trim().toLowerCase());
    return matchesQuery && (section === "all" || t.section === section);
  });
  const qrUrl = (token: string) => `${base}/t/${token}`;
  const copyQr = async (token: string) => {
    try { await navigator.clipboard.writeText(qrUrl(token)); notifySuccess("Table link copied", "table-link-copied"); }
    catch { notifySuccess("Open the table link to copy it from your browser", "table-link-copy-fallback"); }
  };

  return (
    <div className="grid gap-4">
      <section className={`${cardCls} p-4 sm:p-5`} aria-labelledby="tables-heading">
        <div className="flex flex-wrap items-start gap-3">
          <div>
            <p className={sectionTitleCls}>Restaurant setup</p>
            <h2 id="tables-heading" className="font-display text-xl mt-1">Tables & QR stands</h2>
            <p className="text-sm text-stone-500 mt-1 max-w-2xl">Keep one permanent QR stand at each table. Staff can rearrange the floor plan without changing printed links.</p>
          </div>
          <a href="/owner/qr-print" target="_blank" rel="noreferrer" className={`${btnSmOutline} sm:ml-auto`}><Printer className="w-4 h-4" /> Print QR sheet</a>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-5" aria-label="Table summary">
          <Summary label="Active tables" value={tables.length} />
          <Summary label="Sections" value={sections.length} />
          <Summary label="QR ready" value={tables.filter((t) => Boolean(t.qrToken)).length} />
          <Summary label="Total seats" value={tables.reduce((sum, t) => sum + t.seats, 0)} />
        </div>

        <div className="flex flex-col sm:flex-row gap-2 mt-5">
          <label className="relative flex-1 min-w-0">
            <Search className="absolute left-3.5 top-3.5 w-4 h-4 text-stone-400" aria-hidden />
            <span className="sr-only">Search tables</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search table, section, or seats" className={`${inputCls} pl-10`} />
          </label>
          <label className="sm:w-48">
            <span className="sr-only">Filter by section</span>
            <select value={section} onChange={(e) => setSection(e.target.value)} className={inputCls}>
              <option value="all">All sections</option>
              {sections.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        </div>

        <div className="mt-4 hidden md:block overflow-x-auto rounded-xl border border-stone-200">
          <table className="w-full text-sm" aria-label="Restaurant tables">
            <thead className="bg-stone-50 text-left text-xs uppercase tracking-wide text-stone-500">
              <tr><th className="px-4 py-3 font-semibold">Table</th><th className="px-4 py-3 font-semibold">Section</th><th className="px-4 py-3 font-semibold">Seats</th><th className="px-4 py-3 font-semibold">QR status</th><th className="px-4 py-3 font-semibold text-right">Actions</th></tr>
            </thead>
            <tbody className="divide-y divide-stone-100 bg-white">
              {filtered.map((t) => <DesktopRow key={t.id} table={t} url={qrUrl(t.qrToken)} onCopy={() => copyQr(t.qrToken)} onRotate={() => ask({ title: `Replace the QR code for Table ${t.label}?`, description: "The old printed code stops working right away. Only do this for a lost or damaged stand, and print the new code before service.", label: "Replace QR code", body: { action: "rotateToken", id: t.id } })} onRemove={() => ask({ title: `Remove Table ${t.label}?`, description: "Its QR code stops working. Past sessions and bills stay in the records.", label: "Remove table", body: { action: "deleteTable", id: t.id } })} />)}
            </tbody>
          </table>
        </div>

        <div className="grid gap-2.5 mt-4 md:hidden">
          {filtered.map((t) => {
            const open = menuId === t.id;
            return <article key={t.id} className="border border-stone-200 rounded-xl p-3.5 bg-white">
              <div className="flex items-start gap-3">
                <div className="w-10 h-10 rounded-xl bg-stone-100 flex items-center justify-center shrink-0"><QrCode className="w-5 h-5 text-stone-700" /></div>
                <div className="min-w-0 flex-1"><div className="flex items-center gap-2"><h3 className="font-display text-lg">Table {t.label}</h3><span className="w-2 h-2 rounded-full bg-emerald-500" aria-label="QR ready" /></div><p className="text-sm text-stone-500 mt-0.5">{t.section} · {t.seats} seats</p></div>
                <button type="button" onClick={() => setMenuId(open ? null : t.id)} className="min-h-10 min-w-10 rounded-lg flex items-center justify-center active:bg-stone-100" aria-label={`More actions for Table ${t.label}`} aria-expanded={open}><MoreHorizontal className="w-5 h-5" /></button>
              </div>
              <div className="flex gap-2 mt-3"><a href={`/t/${t.qrToken}`} target="_blank" rel="noreferrer" className={`${btnSmOutline} flex-1`}><ExternalLink className="w-4 h-4" /> Open table</a><button type="button" onClick={() => copyQr(t.qrToken)} className={`${btnSmOutline} flex-1`}><Copy className="w-4 h-4" /> Copy link</button></div>
              {open && <div className="grid sm:grid-cols-2 gap-2 mt-2 pt-2 border-t border-stone-100"><a href={`/owner/qr-print?table=${t.id}`} target="_blank" rel="noreferrer" className={btnSmOutline}><Printer className="w-4 h-4" /> Print stand</a><button type="button" onClick={() => ask({ title: `Replace the QR code for Table ${t.label}?`, description: "The old printed code stops working right away. Only do this for a lost or damaged stand, and print the new code before service.", label: "Replace QR code", body: { action: "rotateToken", id: t.id } })} className={btnSmOutline}>Replace QR</button><button type="button" onClick={() => ask({ title: `Remove Table ${t.label}?`, description: "Its QR code stops working. Past sessions and bills stay in the records.", label: "Remove table", body: { action: "deleteTable", id: t.id } })} className={`${btnSmOutline} text-red-700 border-red-200`}><Trash2 className="w-4 h-4" /> Remove table</button></div>}
            </article>;
          })}
          {filtered.length === 0 && <EmptyState />}
        </div>

        <div className="border-t border-stone-100 mt-5 pt-4">
          <p className="text-sm font-semibold text-stone-800">Add a table</p>
          <div className="grid sm:grid-cols-[1fr_120px_1fr_auto] gap-2 mt-2">
            <input value={form.label} onChange={(e) => setForm({ ...form, label: e.target.value })} placeholder="Label e.g. 9" aria-label="Table label" className={inputCls} />
            <input value={form.seats} onChange={(e) => setForm({ ...form, seats: e.target.value })} placeholder="Seats" aria-label="Seats" inputMode="numeric" className={inputCls} />
            <input value={form.section} onChange={(e) => setForm({ ...form, section: e.target.value })} placeholder="Section" aria-label="Section" className={inputCls} />
            <button onClick={() => { if (!form.label.trim() || Number(form.seats) < 1) return; act({ action: "addTable", label: form.label.trim(), seats: Number(form.seats), section: form.section.trim() || "Dining room" }); setForm({ label: "", seats: "4", section: form.section || "Dining room" }); }} className={`${btnDark} w-full`}>Add table</button>
          </div>
        </div>
        <p className="text-xs text-stone-400 mt-3">QR codes stay the same until you explicitly replace one. Use the three-dot menu for less-common actions.</p>
      </section>
      <FloorPlanEditor state={state} act={act} />
    </div>
  );
}

function Summary({ label, value }: { label: string; value: number }) { return <div className="rounded-xl bg-stone-50 border border-stone-100 px-3 py-2.5"><p className="text-xs text-stone-500">{label}</p><p className="font-display text-xl mt-0.5 tabular-nums">{value}</p></div>; }
function EmptyState() { return <div className="rounded-xl border border-dashed border-stone-300 p-6 text-center text-sm text-stone-500">No tables match that filter.</div>; }
function DesktopRow({ table: t, url, onCopy, onRotate, onRemove }: { table: OwnerState["tables"][number]; url: string; onCopy: () => void; onRotate: () => void; onRemove: () => void }) {
  return <tr><td className="px-4 py-3 font-medium">Table {t.label}</td><td className="px-4 py-3 text-stone-600">{t.section}</td><td className="px-4 py-3 tabular-nums">{t.seats}</td><td className="px-4 py-3"><span className="inline-flex items-center gap-1.5 text-emerald-700"><span className="w-2 h-2 rounded-full bg-emerald-500" /> Ready</span></td><td className="px-4 py-3"><div className="flex justify-end gap-2"><a href={`/t/${t.qrToken}`} target="_blank" rel="noreferrer" className={btnSmOutline}>Open</a><button type="button" onClick={onCopy} className={btnSmOutline}>Copy link</button><button type="button" onClick={onRotate} className={btnSmOutline}>Replace QR</button><button type="button" onClick={onRemove} className="min-h-10 px-3 rounded-lg border border-red-200 text-sm font-medium text-red-700 hover:bg-red-50">Remove</button></div><span className="sr-only">{url}</span></td></tr>;
}
