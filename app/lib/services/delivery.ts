// Simulated courier quotes — clearly labelled simulated in the UI. No real provider accounts exist.
export interface DeliverySettings {
  providers: { drive: { on: boolean; feeCents: number }; uber: { on: boolean }; skip: { on: boolean; feeCents: number } };
  routingMode: "cheapest" | "fastest" | "preferred";
  preferredProvider?: string;
  feePayer: "guest" | "split" | "restaurant";
  radiusKm: number;
  prepPaddingMin: number;
}
export const defaultDelivery = (): DeliverySettings => ({
  providers: { drive: { on: true, feeCents: 850 }, uber: { on: true }, skip: { on: true, feeCents: 795 } },
  routingMode: "cheapest", feePayer: "guest", radiusKm: 8, prepPaddingMin: 10,
});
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
