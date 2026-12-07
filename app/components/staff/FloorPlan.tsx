"use client";
import { money } from "@/components/shared/format";
import { STATUS_DOT, STATUS_TEXT } from "@/components/staff/TableCard";
import { autoPosition, shapeOf } from "@/lib/floor-layout";
import type { FloorEntry } from "@/lib/client/types";

/** The visual floor plan (scope §14): the owner's arranged layout —
    sections as zones, tables at their saved positions and shapes, each
    carrying its live status. This is the same layout the owner edits
    under Owner → Tables & QR; there is no second, separate staff map.
    Tables the owner hasn't placed yet are auto-arranged in the zone so
    the plan is never blank. Combined tables appear once, as their
    group entry ("T5 (+T6)"), with a shared ring. */

/** Short status words for plan chips — the full wording lives in the
    chip's aria-label and in the list view; a chip is too small for
    "Needs clearing" without truncating mid-word. */
const STATUS_SHORT: Record<string, string> = {
  empty: "Empty", ordering: "Ordering", waiting_approval: "Waiting", open_balance: "Bill open", help: "Calling", paid: "Paid",
};

const STATUS_FILL: Record<string, string> = {
  empty: "bg-white border-stone-300",
  ordering: "bg-emerald-50 border-emerald-400",
  waiting_approval: "bg-amber-50 border-amber-400",
  open_balance: "bg-white border-stone-800",
  help: "bg-red-50 border-red-400",
  paid: "bg-emerald-50 border-emerald-400",
};

export function FloorPlan({ floor, selectedId, combineSel, combineMode, onSelect, onToggleCombine }: {
  floor: FloorEntry[]; selectedId: number | null; combineSel: number[]; combineMode: boolean;
  onSelect: (f: FloorEntry) => void; onToggleCombine: (tableId: number, on: boolean) => void;
}) {
  const sections = [...new Set(floor.map((f) => f.section))];
  return (
    <>
      {sections.map((sec) => {
        const entries = floor.filter((f) => f.section === sec);
        return (
          <section key={sec} className="mb-5">
            <h3 className="text-sm font-semibold text-stone-500 uppercase tracking-wide mb-2">{sec}</h3>
            <div className="relative w-full rounded-2xl border border-stone-200 bg-[#f7f3ec] overflow-hidden" style={{ aspectRatio: "4 / 3" }} role="group" aria-label={`${sec} floor plan`}>
              {entries.map((f, i) => {
                const placed = f.layout.posX !== null && f.layout.posY !== null;
                const pos = placed ? { x: f.layout.posX as number, y: f.layout.posY as number } : autoPosition(i, entries.length);
                const shape = shapeOf(f.layout.shape);
                const inCombine = combineSel.includes(f.primaryTableId);
                const selected = selectedId === f.primaryTableId;
                const fill = f.needsClearing ? "bg-stone-100 border-stone-400" : STATUS_FILL[f.status] ?? STATUS_FILL.empty;
                const shapeCls = shape === "round"
                  ? "rounded-full aspect-square w-[19%] min-w-[74px] max-w-[128px]"
                  : shape === "square"
                    ? "rounded-2xl w-[18%] min-w-[72px] max-w-[124px]"
                    : "rounded-2xl w-[24%] min-w-[92px] max-w-[168px]";
                return (
                  <button key={f.primaryTableId} type="button"
                    onClick={() => { if (combineMode) onToggleCombine(f.primaryTableId, !inCombine); else onSelect(f); }}
                    aria-pressed={combineMode ? inCombine : undefined}
                    aria-label={`${f.label}, ${f.needsClearing ? "Needs clearing" : STATUS_TEXT[f.status] ?? f.status}${f.dueCents > 0 ? `, bill open ${money(f.dueCents)}` : ""}`}
                    className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 px-2 py-2 text-center shadow-sm transition duration-150 active:scale-[0.96] ${shapeCls} ${fill} ${selected ? "ring-2 ring-stone-900 border-stone-900 z-10" : ""} ${f.members.length > 1 ? "ring-1 ring-stone-400" : ""} ${inCombine ? "!bg-[#efe9df] border-stone-900" : ""}`}
                    style={{ left: `${pos.x}%`, top: `${pos.y}%` }}>
                    <span className="block font-display text-[15px] leading-tight truncate">{f.label}</span>
                    <span className="flex items-center justify-center gap-1.5 text-[11px] text-stone-600 mt-0.5">
                      <span className={`w-2 h-2 rounded-full shrink-0 ${f.needsClearing ? "bg-stone-400" : STATUS_DOT[f.status] ?? "bg-stone-300"}`} />
                      <span className="truncate">{f.needsClearing ? "Clearing" : STATUS_SHORT[f.status] ?? f.status}</span>
                    </span>
                    {f.dueCents > 0 && <span className="block text-[11px] font-semibold tabular-nums mt-0.5">{money(f.dueCents)} open</span>}
                    {f.pendingCount > 0 && <span className="block text-[11px] font-semibold text-amber-700 mt-0.5">{f.pendingCount} waiting</span>}
                    {f.openCallCount > 0 && <span className="block text-[11px] font-semibold text-red-700 mt-0.5">Calling staff</span>}
                    {combineMode && (
                      <span className={`absolute -top-2 -right-2 w-6 h-6 rounded-full border-2 ${inCombine ? "bg-stone-900 border-stone-900 text-white" : "bg-white border-stone-300 text-transparent"} flex items-center justify-center text-xs font-bold`} aria-hidden>✓</span>
                    )}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
    </>
  );
}
