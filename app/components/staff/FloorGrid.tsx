"use client";
import { btnSmDark, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { TableCard } from "@/components/staff/TableCard";
import type { FloorEntry } from "@/lib/client/types";

export function FloorGrid({ floor, selectedId, combineSel, onSelect, onToggleCombine, onCombineRequest, onClearCombine }: {
  floor: FloorEntry[]; selectedId: number | null; combineSel: number[];
  onSelect: (f: FloorEntry) => void; onToggleCombine: (tableId: number, on: boolean) => void;
  onCombineRequest: () => void; onClearCombine: () => void;
}) {
  const sections = [...new Set(floor.map((f) => f.section))];
  return (
    <>
      {combineSel.length >= 2 && (
        <div className={`mb-4 ${cardCls} flex flex-wrap items-center gap-2 text-sm px-4 py-3 animate-rise`}>
          <span className="font-medium">{combineSel.length} tables selected</span>
          <span className="ml-auto flex gap-2">
            <button onClick={onCombineRequest} className={btnSmDark}>Combine into one bill</button>
            <button onClick={onClearCombine} className={btnSmOutline}>Clear selection</button>
          </span>
        </div>
      )}

      {sections.map((sec) => (
        <section key={sec} className="mb-5">
          <h2 className={`${sectionTitleCls} mb-2.5`}>{sec}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
            {floor.filter((f) => f.section === sec).map((f) => (
              <TableCard key={f.primaryTableId} entry={f} selected={selectedId === f.primaryTableId}
                inCombine={combineSel.includes(f.primaryTableId)}
                onSelect={onSelect} onToggleCombine={onToggleCombine} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
