// Simulated courier quotes — clearly labelled simulated in the UI. No real provider accounts exist.
export type DeliveryFeeMode = "pass" | "flat" | "absorb";
export interface DeliverySettings {
  providers: { drive: { on: boolean; feeCents: number }; uber: { on: boolean }; skip: { on: boolean; feeCents: number } };
  routingMode: "cheapest" | "fastest" | "preferred";
  preferredProvider?: string;
  // How the courier cost is shared with the guest (owner setting):
  //  pass   — guest pays the full courier quote
  //  flat   — guest pays one flat amount; the restaurant covers the rest
  //           (and keeps the difference when the quote comes in lower)
  //  absorb — free delivery for the guest; the restaurant pays it all
  feeMode: DeliveryFeeMode;
  flatFeeCents: number;
  // Optional: delivery is free once the food subtotal reaches this amount
  // (only applies to pass/flat). null = no threshold.
  freeOverCents: number | null;
  radiusKm: number;
  prepPaddingMin: number;
}
export const defaultDelivery = (): DeliverySettings => ({
  providers: { drive: { on: true, feeCents: 850 }, uber: { on: true }, skip: { on: true, feeCents: 795 } },
  routingMode: "cheapest", feeMode: "pass", flatFeeCents: 499, freeOverCents: null, radiusKm: 8, prepPaddingMin: 10,
});
// What the guest is charged for delivery, given the winning courier quote
// and the food subtotal. The restaurant's true cost is always the quote;
// the difference is the restaurant's absorbed amount (negative in flat mode
// when the quote is below the flat fee — the restaurant keeps it).
export function guestFeeFor(quoteFeeCents: number, subtotalCents: number, s: DeliverySettings): number {
  if (s.feeMode === "absorb") return 0;
  if (s.freeOverCents !== null && s.freeOverCents !== undefined && subtotalCents >= s.freeOverCents) return 0;
  if (s.feeMode === "flat") return s.flatFeeCents;
  return quoteFeeCents;
}
export interface Quote { provider: string; label: string; feeCents: number; etaMin: number; available: boolean }
export function simulatedQuotes(distanceKm: number, s: DeliverySettings): Quote[] {
  const q: Quote[] = [];
  if (s.providers.drive.on) q.push({ provider: "drive", label: "DoorDash Drive", feeCents: s.providers.drive.feeCents, etaMin: Math.round(25 + distanceKm * 3), available: distanceKm <= s.radiusKm });
  if (s.providers.uber.on) q.push({ provider: "uber", label: "Uber Direct", feeCents: Math.round(699 + distanceKm * 62), etaMin: Math.round(20 + distanceKm * 3), available: distanceKm <= s.radiusKm });
  if (s.providers.skip.on) q.push({ provider: "skip", label: "SkipGo", feeCents: s.providers.skip.feeCents, etaMin: Math.round(28 + distanceKm * 3), available: distanceKm <= s.radiusKm });
  return q;
}
export function pickQuote(quotes: Quote[], s: DeliverySettings): Quote | null {
  const avail = quotes.filter((x) => x.available);
  if (!avail.length) return null;
  if (s.routingMode === "fastest") return [...avail].sort((a, b) => a.etaMin - b.etaMin)[0];
  if (s.routingMode === "preferred" && s.preferredProvider) {
    const p = avail.find((x) => x.provider === s.preferredProvider);
    if (p) return p;
  }
  return [...avail].sort((a, b) => a.feeCents - b.feeCents)[0];
}
// Deterministic simulated distance from an address string (demo only).
export function simulatedDistanceKm(address: string): number {
  let h = 0; for (const c of address) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return Math.round((0.6 + (h % 90) / 10) * 10) / 10; // 0.6 – 9.5 km
}
