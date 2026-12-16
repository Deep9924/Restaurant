export type PromoKind = "pct" | "amt";

/** Calculate a promo discount from a subtotal in cents. */
export function discountFor(subtotalCents: number, kind: string, value: number): number {
  const subtotal = Math.max(0, Math.round(subtotalCents));
  const amount = Math.max(0, Math.round(value));
  if (kind === "amt") return Math.min(subtotal, amount);
  return Math.min(subtotal, Math.round(subtotal * Math.min(100, amount) / 100));
}

/** Allocate a subtotal discount across line amounts using largest-remainder rounding. */
export function allocateDiscount(amounts: number[], discountCents: number): number[] {
  const clean = amounts.map((amount) => Math.max(0, Math.round(amount)));
  const total = clean.reduce((sum, amount) => sum + amount, 0);
  const discount = Math.min(total, Math.max(0, Math.round(discountCents)));
  if (!total || !discount) return clean;

  const raw = clean.map((amount) => amount * discount / total);
  const floors = raw.map((amount) => Math.floor(amount));
  let remainder = discount - floors.reduce((sum, amount) => sum + amount, 0);
  const order = raw.map((amount, index) => ({ index, fraction: amount - Math.floor(amount) }))
    .sort((a, b) => b.fraction - a.fraction || a.index - b.index);
  for (const { index } of order) {
    if (remainder <= 0) break;
    floors[index] += 1;
    remainder -= 1;
  }
  return clean.map((amount, index) => Math.max(0, amount - floors[index]));
}
