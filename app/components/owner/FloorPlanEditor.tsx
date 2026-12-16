"use client";
import { useRef, useState } from "react";
import { btnDark, btnSmOutline, cardCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import { autoPosition, clampPct, shapeOf, TABLE_SHAPES, type TableShape } from "@/lib/floor-layout";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

type Pos = { x: number; y: number; shape: TableShape };

/** Owner floor-plan editor (scope §14): drag each table to where it
    really sits in its section, pick its shape, save — the staff floor
    view renders exactly this layout, live. Positions are percentages of
    the section zone, so the same plan works at every screen width. */
export function FloorPlanEditor({ state, act }: { state: OwnerState; act: OwnerActFn }) {
  const tables = state.tables.filter((t) => t.active === 1);
  const sections = [...new Set(tables.map((t) => t.section))];
  const [pos, setPos] = useState<Record<number, Pos>>(() => {
    const init: Record<number, Pos> = {};
    for (const sec of sections) {
      const inSec = tables.filter((t) => t.section === sec);
      inSec.forEach((t, i) => {
        init[t.id] = t.posX !== null && t.posY !== null
          ? { x: t.posX, y: t.posY, shape: shapeOf(t.shape) }
          : { ...autoPosition(i, inSec.length), shape: shapeOf(t.shape) };
      });
    }
    return init;
  });
  const [selected, setSelected] = useState<number | null>(null);
  const [dirty, setDirty] = useState(false);
  const drag = useRef<{ id: number; zone: HTMLElement } | null>(null);

  const snap = (value: number) => Math.round(clampPct(value) / 5) * 5;

  const moveTo = (e: React.PointerEvent, id: number) => {
    const d = drag.current;
    if (!d || d.id !== id) return;
    const r = d.zone.getBoundingClientRect();
    const x = snap(((e.clientX - r.left) / r.width) * 100);
    const y = snap(((e.clientY - r.top) / r.height) * 100);
    setDirty(true);
    setPos((p) => ({ ...p, [id]: { ...p[id], x, y } }));
  };

  const autoArrange = (sec: string) => {
    const inSec = tables.filter((t) => t.section === sec);
    setPos((p) => {
      const next = { ...p };
      inSec.forEach((t, i) => { next[t.id] = { ...next[t.id], ...autoPosition(i, inSec.length) }; });
      return next;
    });
    setDirty(true);
  };

  const save = async () => {
    const d = await act({ action: "saveTableLayout", tables: tables.map((t) => ({ id: t.id, posX: pos[t.id].x, posY: pos[t.id].y, shape: pos[t.id].shape })) });
    if ((d as { ok?: boolean })?.ok) { setDirty(false); notifySuccess("Floor plan saved — staff see it now.", "floor-saved"); }
  };

  const sel = tables.find((t) => t.id === selected) ?? null;
  const shapeLabel: Record<TableShape, string> = { rect: "Rectangle", round: "Round", square: "Square" };

  return (
    <div className={`${cardCls} p-5`}>
      <div className="flex flex-wrap items-center gap-2 mb-1.5">
          <h2 className="font-display text-base">Floor plan</h2>
          {dirty && <span className="text-xs font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded-full px-2.5 py-1">Unsaved changes</span>}
          <button onClick={save} disabled={!dirty} className={`${btnDark} ml-auto min-h-11 px-5`}>Save floor plan</button>
      </div>
      <p className="text-sm text-stone-500 mb-4">Drag tables into place. Positions snap to a light 5% grid so the plan stays tidy on every screen size. Staff see the saved layout with live status.</p>

      {sections.map((sec) => (
        <div key={sec} className="mb-5">
          <div className="flex items-center gap-2 mb-2">
            <h3 className="text-sm font-semibold text-stone-500 uppercase tracking-wide">{sec}</h3>
            <button onClick={() => autoArrange(sec)} className={`${btnSmOutline} ml-auto`}>Auto-arrange</button>
          </div>
          <div data-zone className="relative w-full rounded-2xl border border-stone-200 bg-[#f7f3ec] overflow-hidden touch-none" style={{ aspectRatio: "4 / 3" }}>
            {tables.filter((t) => t.section === sec).map((t) => {
              const p = pos[t.id];
              const shapeCls = p.shape === "round"
                ? "rounded-full aspect-square w-[19%] min-w-[74px] max-w-[128px]"
                : p.shape === "square"
                  ? "rounded-2xl w-[18%] min-w-[72px] max-w-[124px]"
                  : "rounded-2xl w-[24%] min-w-[92px] max-w-[168px]";
              return (
                <button key={t.id} type="button"
                  onPointerDown={(e) => {
                    const zone = (e.currentTarget.closest("[data-zone]") as HTMLElement);
                    drag.current = { id: t.id, zone };
                    e.currentTarget.setPointerCapture(e.pointerId);
                    setSelected(t.id);
                  }}
                  onPointerMove={(e) => moveTo(e, t.id)}
                  onPointerUp={() => { drag.current = null; }}
                  onPointerCancel={() => { drag.current = null; }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 border-2 bg-white px-2 py-2 text-center shadow-sm cursor-grab active:cursor-grabbing touch-none ${shapeCls} ${selected === t.id ? "border-stone-900 ring-2 ring-stone-900 z-10" : "border-stone-300"}`}
                  style={{ left: `${p.x}%`, top: `${p.y}%` }}
                  aria-label={`Table ${t.label}, ${t.seats} seats — drag to move`}>
                  <span className="block font-display text-[17px] leading-tight truncate">T{t.label}</span>
                  <span className="block text-[11px] text-stone-500">{t.seats} seats</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}

      {sel && (
        <div className="flex flex-wrap items-center gap-2 text-sm animate-rise">
          <span className="font-medium">Table {sel.label} shape:</span>
              {TABLE_SHAPES.map((s) => (
            <button key={s} onClick={() => { setDirty(true); setPos((p) => ({ ...p, [sel.id]: { ...p[sel.id], shape: s } })); }}
              aria-pressed={pos[sel.id].shape === s}
              className={`min-h-10 px-3.5 rounded-lg border font-medium transition duration-150 ${pos[sel.id].shape === s ? "bg-stone-900 text-white border-stone-900" : "bg-white border-stone-300 active:bg-stone-100"}`}>
              {shapeLabel[s]}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
