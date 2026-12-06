// Shared numeric guards for API payloads.
export const validTipPercent = (v: unknown): number | null => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
export const numInRange = (v: unknown, min: number, max: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};
