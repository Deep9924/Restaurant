// Display formatting helpers shared by the screens.
export const money = (c: number) => `$${(c / 100).toFixed(2)}`;

// Parse a dollars string ("8.50", "12", "0.99") to integer cents without
// float math — parseFloat(x)*100 is exactly where cents bugs breed.
export function dollarsToCents(s: string): number {
  const t = (s ?? "").trim();
  if (!t) return 0;
  const neg = t.startsWith("-");
  const [d, c = ""] = t.replace("-", "").split(".");
  const cents = (parseInt(d || "0", 10) || 0) * 100 + (parseInt((c + "00").slice(0, 2) || "0", 10) || 0);
  return neg ? -cents : cents;
}

export function elapsed(from: number) {
  const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}
export function timerClass(from: number) {
  const min = (Date.now() - from) / 60000;
  return min < 8 ? "bg-emerald-100 text-emerald-900" : min < 15 ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-900";
}
