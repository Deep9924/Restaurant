// Visual floor plan helpers (scope §14), shared by the staff plan view
// and the owner floor-plan editor. Positions are percentages of the
// section zone (0-100 on both axes), so one layout renders correctly at
// phone, tablet and wall-display widths.

export const TABLE_SHAPES = ["rect", "round", "square"] as const;
export type TableShape = (typeof TABLE_SHAPES)[number];

export function shapeOf(v: string | null | undefined): TableShape {
  return (TABLE_SHAPES as readonly string[]).includes(v ?? "") ? (v as TableShape) : "rect";
}

/** Deterministic fallback spot for a table the owner hasn't placed yet:
    a loose grid inside the zone, so the plan is never a blank canvas and
    never a uniform card grid either once real positions are saved. */
export function autoPosition(index: number, total: number): { x: number; y: number } {
  const cols = total <= 2 ? total : total <= 6 ? 3 : 4;
  const col = index % cols;
  const row = Math.floor(index / cols);
  const rows = Math.max(1, Math.ceil(total / cols));
  return {
    x: Math.round(((col + 0.5) / cols) * 1000) / 10,
    y: Math.round(((row + 0.5) / rows) * 1000) / 10,
  };
}

export function clampPct(v: number): number {
  return Math.min(96, Math.max(4, Math.round(v * 10) / 10));
}
