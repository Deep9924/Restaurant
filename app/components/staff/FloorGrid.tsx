"use client";
import { useEffect, useMemo, useState } from "react";
import { btnSmDark, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { TableCard } from "@/components/staff/TableCard";
import { FloorPlan } from "@/components/staff/FloorPlan";
import type { FloorEntry } from "@/lib/client/types";

type Filter = "all" | "attention" | "available" | "occupied" | "clearing";

export function FloorGrid({ floor, selectedId, combineSel, combineMode, onSelect, onToggleCombineMode, onToggleCombine, onCombineRequest, onClearCombine }: {
  floor: FloorEntry[]; selectedId: number | null; combineSel: number[]; combineMode: boolean;
  onSelect: (f: FloorEntry) => void; onToggleCombineMode: () => void;
  onToggleCombine: (tableId: number, on: boolean) => void;
  onCombineRequest: () => void; onClearCombine: () => void;
}) {
  const sections = [...new Set(floor.map((f) => f.section))];
  const [view, setView] = useState<"plan" | "list">("plan");
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => { const v = localStorage.getItem("tt_floor_view"); if (v === "list" || v === "plan") setView(v); }, []);
  const pick = (v: "plan" | "list") => { setView(v); localStorage.setItem("tt_floor_view", v); };
  const counts = useMemo(() => ({
    all: floor.length,
    attention: floor.filter((f) => f.needsClearing || f.openCallCount > 0 || f.pendingCount > 0 || f.status === "open_balance" || f.status === "waiting_approval").length,
    available: floor.filter((f) => f.status === "empty" && !f.needsClearing).length,
    occupied: floor.filter((f) => f.status !== "empty" && !f.needsClearing).length,
    clearing: floor.filter((f) => f.needsClearing).length,
  }), [floor]);
  const visibleFloor = floor.filter((f) => {
    if (filter === "attention") return f.needsClearing || f.openCallCount > 0 || f.pendingCount > 0 || f.status === "open_balance" || f.status === "waiting_approval";
    if (filter === "available") return f.status === "empty" && !f.needsClearing;
    if (filter === "occupied") return f.status !== "empty" && !f.needsClearing;
    if (filter === "clearing") return f.needsClearing;
    return true;
  });
  return <>
    <div className="flex flex-wrap items-center gap-2 mb-3">
      <h2 className={sectionTitleCls}>Floor</h2>
      <span className="inline-flex rounded-xl border border-stone-300 overflow-hidden" role="group" aria-label="Floor view">
        <button onClick={() => pick("plan")} aria-pressed={view === "plan"} className={`min-h-10 px-3.5 text-sm font-medium transition duration-150 ${view === "plan" ? "bg-stone-900 text-white" : "bg-white text-stone-700 active:bg-stone-100"}`}>Plan</button>
        <button onClick={() => pick("list")} aria-pressed={view === "list"} className={`min-h-10 px-3.5 text-sm font-medium transition duration-150 ${view === "list" ? "bg-stone-900 text-white" : "bg-white text-stone-700 active:bg-stone-100"}`}>List</button>
      </span>
      <button onClick={onToggleCombineMode} className={`${combineMode ? btnSmDark : btnSmOutline} ml-auto`} aria-pressed={combineMode}>{combineMode ? "Done combining" : "Combine tables"}</button>
    </div>

    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2 mb-4" aria-label="Floor summary filters">
      <FilterButton label="All tables" count={counts.all} active={filter === "all"} onClick={() => setFilter("all")} />
      <FilterButton label="Needs attention" count={counts.attention} active={filter === "attention"} onClick={() => setFilter("attention")} tone="amber" />
      <FilterButton label="Available" count={counts.available} active={filter === "available"} onClick={() => setFilter("available")} tone="green" />
      <FilterButton label="Occupied" count={counts.occupied} active={filter === "occupied"} onClick={() => setFilter("occupied")} />
      <FilterButton label="Needs clearing" count={counts.clearing} active={filter === "clearing"} onClick={() => setFilter("clearing")} tone="red" />
    </div>

    {combineMode && combineSel.length < 2 && <p className="text-sm text-stone-500 mb-3 animate-rise">Tick two or more tables — they will share one session and one bill.</p>}
    {combineSel.length >= 2 && <div className={`mb-4 ${cardCls} flex flex-wrap items-center gap-2 text-sm px-4 py-3 animate-rise`}><span className="font-medium">{combineSel.length} tables selected</span><span className="ml-auto flex gap-2"><button onClick={onCombineRequest} className={btnSmDark}>Combine into one bill</button><button onClick={onClearCombine} className={btnSmOutline}>Clear selection</button></span></div>}

    {visibleFloor.length === 0 ? <div className="rounded-2xl border border-dashed border-stone-300 bg-white p-8 text-center text-sm text-stone-500">No tables match this filter.</div> : view === "plan" ? <FloorPlan floor={visibleFloor} selectedId={selectedId} combineSel={combineSel} combineMode={combineMode} onSelect={onSelect} onToggleCombine={onToggleCombine} /> : sections.map((sec) => {
      const entries = visibleFloor.filter((f) => f.section === sec);
      if (!entries.length) return null;
      return <section key={sec} className="mb-5"><h2 className={`${sectionTitleCls} mb-2.5`}>{sec}</h2><div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">{entries.map((f) => <TableCard key={f.primaryTableId} entry={f} selected={selectedId === f.primaryTableId} inCombine={combineSel.includes(f.primaryTableId)} combineMode={combineMode} onSelect={onSelect} onToggleCombine={onToggleCombine} />)}</div></section>;
    })}
  </>;
}

function FilterButton({ label, count, active, onClick, tone = "stone" }: { label: string; count: number; active: boolean; onClick: () => void; tone?: "stone" | "amber" | "green" | "red" }) {
  const dot = tone === "amber" ? "bg-amber-500" : tone === "green" ? "bg-emerald-500" : tone === "red" ? "bg-red-500" : "bg-stone-400";
  return <button type="button" onClick={onClick} aria-pressed={active} className={`min-h-[58px] rounded-xl border px-3 py-2 text-left transition ${active ? "border-stone-900 bg-stone-900 text-white" : "border-stone-200 bg-white text-stone-700 active:bg-stone-50"}`}><span className="flex items-center gap-2 text-xs leading-tight"><span className={`w-2 h-2 rounded-full ${active ? "bg-white" : dot}`} />{label}</span><span className="block font-display text-xl tabular-nums mt-0.5">{count}</span></button>;
}
