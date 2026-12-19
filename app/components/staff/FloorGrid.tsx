"use client";
import { useEffect, useState } from "react";
import { btnSmDark, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { TableCard } from "@/components/staff/TableCard";
import { FloorPlan } from "@/components/staff/FloorPlan";
import type { FloorEntry } from "@/lib/client/types";

export function FloorGrid({ floor, selectedId, combineSel, combineMode, onSelect, onToggleCombineMode, onToggleCombine, onCombineRequest, onClearCombine }: {
  floor: FloorEntry[]; selectedId: number | null; combineSel: number[]; combineMode: boolean;
  onSelect: (f: FloorEntry) => void; onToggleCombineMode: () => void;
  onToggleCombine: (tableId: number, on: boolean) => void;
  onCombineRequest: () => void; onClearCombine: () => void;
}) {
  const sections = [...new Set(floor.map((f) => f.section))];
  // The visual plan is the default (scope §14); the card list stays one
  // tap away for narrow phones or anyone who prefers it.
  const [view, setView] = useState<"plan" | "list">("plan");
  useEffect(() => { const v = localStorage.getItem("tt_floor_view"); if (v === "list" || v === "plan") setView(v); }, []);
  const pick = (v: "plan" | "list") => { setView(v); localStorage.setItem("tt_floor_view", v); };
  return (
    <>
      <div className="flex flex-wrap items-center gap-2 mb-3">
        <h2 className={`${sectionTitleCls}`}>Floor</h2>
        <span className="inline-flex rounded-xl border border-stone-300 overflow-hidden" role="group" aria-label="Floor view">
          <button onClick={() => pick("plan")} aria-pressed={view === "plan"} className={`min-h-11 px-3.5 text-sm font-medium transition duration-150 ${view === "plan" ? "bg-stone-900 text-white" : "bg-white text-stone-700 active:bg-stone-100"}`}>Plan</button>
          <button onClick={() => pick("list")} aria-pressed={view === "list"} className={`min-h-11 px-3.5 text-sm font-medium transition duration-150 ${view === "list" ? "bg-stone-900 text-white" : "bg-white text-stone-700 active:bg-stone-100"}`}>List</button>
        </span>
        <button onClick={onToggleCombineMode} className={`${combineMode ? btnSmDark : btnSmOutline} ml-auto`} aria-pressed={combineMode}>
          {combineMode ? "Done combining" : "Combine tables"}
        </button>
      </div>
      {combineMode && combineSel.length < 2 && (
        <p className="text-sm text-stone-500 mb-3 animate-rise">Tick two or more tables — they will share one session and one bill.</p>
      )}
      {combineSel.length >= 2 && (
        <div className={`mb-4 ${cardCls} flex flex-wrap items-center gap-2 text-sm px-4 py-3 animate-rise`}>
          <span className="font-medium">{combineSel.length} tables selected</span>
          <span className="ml-auto flex gap-2">
            <button onClick={onCombineRequest} className={btnSmDark}>Combine into one bill</button>
            <button onClick={onClearCombine} className={btnSmOutline}>Clear selection</button>
          </span>
        </div>
      )}

      {view === "plan" ? (
        <FloorPlan floor={floor} selectedId={selectedId} combineSel={combineSel} combineMode={combineMode}
          onSelect={onSelect} onToggleCombine={onToggleCombine} />
      ) : (
        sections.map((sec) => (
          <section key={sec} className="mb-5">
            <h2 className={`${sectionTitleCls} mb-2.5`}>{sec}</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-3">
              {floor.filter((f) => f.section === sec).map((f) => (
                <TableCard key={f.primaryTableId} entry={f} selected={selectedId === f.primaryTableId}
                  inCombine={combineSel.includes(f.primaryTableId)} combineMode={combineMode}
                  onSelect={onSelect} onToggleCombine={onToggleCombine} />
              ))}
            </div>
          </section>
        ))
      )}
    </>
  );
}
