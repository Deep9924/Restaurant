import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

export const now = () => Date.now();
export const sha = (s: string) => createHash("sha256").update(s).digest("hex");

// Credential hashing: scrypt with a per-credential random salt (format
// "s1:<salt>:<hash>"). The previous unsalted SHA-256 format is still accepted
// by the *Matches helpers so existing staff rows keep working; callers re-hash
// on successful sign-in, which migrates rows transparently.
function hashSecret(secret: string, kind: "pin" | "pw"): string {
  const salt = randomBytes(16);
  const h = scryptSync(`tt-${kind}:${secret}`, salt, 32, { N: 16384, r: 8, p: 1 });
  return `s1:${salt.toString("base64url")}:${h.toString("base64url")}`;
}
export const pinHash = (pin: string) => hashSecret(pin, "pin");
export const passwordHash = (pw: string) => hashSecret(pw, "pw");
export function secretMatches(stored: string | null | undefined, secret: string, kind: "pin" | "pw"): boolean {
  if (!stored) return false;
  if (stored.startsWith("s1:")) {
    const [, saltB64, hashB64] = stored.split(":");
    if (!saltB64 || !hashB64) return false;
    const expected = Buffer.from(hashB64, "base64url");
    if (!expected.length) return false;
    const actual = scryptSync(`tt-${kind}:${secret}`, Buffer.from(saltB64, "base64url"), expected.length, { N: 16384, r: 8, p: 1 });
    return timingSafeEqual(expected, actual);
  }
  const legacy = Buffer.from(sha(`tt-${kind}:${secret}`));
  const storedBuf = Buffer.from(stored);
  return legacy.length === storedBuf.length && timingSafeEqual(legacy, storedBuf);
}
export const pinMatches = (stored: string | null | undefined, pin: string) => secretMatches(stored, pin, "pin");
export const passwordMatches = (stored: string | null | undefined, pw: string) => secretMatches(stored, pw, "pw");
export const isLegacySecret = (stored: string | null | undefined) => Boolean(stored) && !stored!.startsWith("s1:");

export const token = (n = 18) => randomBytes(n).toString("base64url");
// Table QR tokens: ~128-bit random suffix, no guessable structure beyond a
// human-readable slug of the table label.
export const qrTokenFor = (label: string) => `${label.toLowerCase().replace(/[^a-z0-9]/g, "")}-${token(16)}`;
// Retention reward codes: crypto-random (was Math.random).
export const rewardCode = () => `EO-${randomBytes(6).toString("hex").toUpperCase()}`;
// Screen pairing codes: crypto-random 6 digits (was Math.random).
export const pairingCode = () => String(100000 + (randomBytes(4).readUInt32BE(0) % 900000));

// Shared numeric guards for API payloads.
export const validTipPercent = (v: unknown): number | null => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) && n >= 0 && n <= 100 ? n : null;
};
export const numInRange = (v: unknown, min: number, max: number): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
};

// Start of the current day in a specific IANA timezone (for daily reports —
// the server's own timezone is not necessarily the restaurant's).
export function dayStartInTimezone(tz: string, at = Date.now()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
    }).formatToParts(new Date(at));
    const p: Record<string, number> = {};
    for (const part of parts) if (part.type !== "literal") p[part.type] = Number(part.value);
    const wallAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const offset = wallAsUtc - Math.floor(at / 1000) * 1000;
    return Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0) - offset;
  } catch {
    const d = new Date(at); d.setHours(0, 0, 0, 0); return d.getTime();
  }
}
export const J = <T,>(s: string | null | undefined, fallback: T): T => {
  try { return JSON.parse(s ?? "") as T; } catch { return fallback; }
};

export interface LineForTax { amountCents: number; isAlcohol: boolean }
export function calcTax(lines: LineForTax[], gstBps: number, pstBps: number, liquorBps: number) {
  let gst = 0, pst = 0;
  for (const l of lines) {
    gst += Math.round((l.amountCents * gstBps) / 10000);
    pst += Math.round((l.amountCents * (l.isAlcohol ? liquorBps : pstBps)) / 10000);
  }
  return { gstCents: gst, pstCents: pst, taxCents: gst + pst };
}

export function haversineM(lat1: number, lng1: number, lat2: number, lng2: number) {
  const R = 6371000, toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1), dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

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
