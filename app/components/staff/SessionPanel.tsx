"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { money } from "@/components/shared/format";
import { btnOutline, btnSmDark, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import type { FloorEntry, StaffState } from "@/lib/client/types";
import type { StaffActFn } from "@/components/staff/types";

export function SessionPanel({ state, selected, act, onRequestClose, onWriteOff, onSeparate }: {
  state: StaffState; selected: FloorEntry | null; act: StaffActFn;
  onRequestClose: () => void;
  onWriteOff: (share: { id: number; label: string; amountCents: number }) => void;
  onSeparate: (target: { id: number; label: string }) => void;
}) {
  const [moveTarget, setMoveTarget] = useState("");
  const [moveMsg, setMoveMsg] = useState("");
  return (
    <aside className={`${cardCls} p-4`}>
      {!selected && (
        <div className="text-center py-4">
          <p className="font-display text-base mb-1">No table selected</p>
          <p className="text-[13px] text-stone-500">Select a table to open its session, move it, or close it out.</p>
        </div>
      )}
      {selected && (
        <div className="text-sm grid gap-4">
          <div>
            <div className="font-display text-[22px] leading-tight">{selected.label}</div>
            <div className="text-stone-500 mt-0.5">{selected.members.length > 1 ? `Combined tables ${selected.members.map((m) => m.label).join(" + ")} · one session, one bill` : `${selected.section} · ${selected.members[0]?.seats ?? 0} seats`}</div>
          </div>
          {!selected.sessionId && (
            <button onClick={() => act({ action: "openSession", tableId: selected.primaryTableId }, "Open session")} className="w-full min-h-12 rounded-xl bg-stone-900 text-white text-[15px] font-semibold transition duration-150 hover:bg-stone-800 active:scale-[0.98]">Open session</button>
          )}
          {selected.needsClearing && (
            <button onClick={async () => { for (const m of selected.members) await act({ action: "clearTable", tableId: m.id }, "Clear table"); }} className={`${btnOutline} w-full`}>Mark cleared</button>
          )}
          {selected.sessionId && (
            <>
              <div className="flex justify-between items-baseline border-y border-stone-100 py-3"><span className="text-stone-500">Bill due</span><span className="font-semibold text-lg tabular-nums">{money(selected.dueCents)}</span></div>
              {selected.shares.filter((s) => s.status === "open").map((s) => (
                <div key={s.id} className="flex items-center justify-between gap-2 border border-stone-200 rounded-xl px-3 py-2.5">
                  <span>Share · {s.label} — <span className="tabular-nums font-medium">{money(s.amountCents)}</span></span>
                  <button onClick={() => onWriteOff({ id: s.id, label: s.label, amountCents: s.amountCents })} className="text-stone-500 underline underline-offset-2 shrink-0">Write off</button>
                </div>
              ))}
              {state.pendingCash.filter((p) => p.sessionId === selected.sessionId).map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-2 border border-amber-200 bg-amber-50 rounded-xl px-3 py-2.5">
                  <span>Cash to confirm — <span className="tabular-nums font-medium">{money(p.amountCents)}</span></span>
                  <button onClick={() => act({ action: "confirmCash", paymentId: p.id }, "Confirm cash")} className={btnSmDark}>Confirm received</button>
                </div>
              ))}
              <div>
                <div className={`${sectionTitleCls} mb-2`}>Move this party</div>
                <div className="flex gap-2">
                  <Select value={moveTarget || undefined} onValueChange={setMoveTarget}>
                    <SelectTrigger className="flex-1" aria-label="Move to table">
                      <SelectValue placeholder="Choose a table…" />
                    </SelectTrigger>
                    <SelectContent>
                      {state.floor.filter((f) => f.primaryTableId !== selected.primaryTableId).map((f) => (
                        <SelectItem key={f.primaryTableId} value={String(f.primaryTableId)}>{f.label}{f.sessionId ? " (occupied)" : ""}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <button onClick={async () => {
                    if (!moveTarget || !selected.sessionId) return;
                    const target = state.floor.find((f) => f.primaryTableId === Number(moveTarget));
                    if (target?.sessionId) { setMoveMsg("That table is occupied — merge the two bills into one, or swap the parties."); return; }
                    setMoveMsg("");
                    await act({ action: "moveSession", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Move session");
                  }} className={btnSmOutline}>Move</button>
                </div>
                {moveMsg && <div className="mt-2.5 grid gap-2">
                  <p className="text-stone-500">{moveMsg}</p>
                  <div className="flex gap-2">
                    <button onClick={async () => { await act({ action: "combine", tableIds: [selected.primaryTableId, Number(moveTarget)] }, "Merge tables"); setMoveMsg(""); }} className={btnSmOutline}>Merge bills</button>
                    <button onClick={async () => { await act({ action: "swapSessions", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Swap sessions"); setMoveMsg(""); }} className={btnSmOutline}>Swap parties</button>
                  </div>
                </div>}
              </div>
              {selected.members.length > 1 && (
                <div>
                  <div className={`${sectionTitleCls} mb-2`}>Combined tables</div>
                  <div className="flex flex-wrap gap-2">
                    {selected.members.slice(1).map((m) => (
                      <button key={m.id} onClick={() => onSeparate({ id: m.id, label: m.label })} className={btnSmOutline}>Separate Table {m.label}</button>
                    ))}
                  </div>
                  <p className="text-xs text-stone-400 mt-1.5">Orders stay with {selected.label} when a table separates.</p>
                </div>
              )}
              {selected.dueCents > 0 && (
                <p className="text-stone-500 leading-relaxed">The bill is still open. Guests can pay from their phones, cash can be confirmed above, and open shares can be written off — the session can close once the balance is settled.</p>
              )}
              <button onClick={onRequestClose} className="w-full min-h-12 rounded-xl border-2 border-stone-900 text-[15px] font-semibold transition duration-150 hover:bg-stone-900 hover:text-white active:scale-[0.98]">Close session</button>
            </>
          )}
        </div>
      )}
    </aside>
  );
}
