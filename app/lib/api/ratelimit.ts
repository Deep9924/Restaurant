// In-memory rate limiting for the single-process standalone server.
// Two shapes: failed-attempt lockouts (auth, pairing, reward redemption) and
// sliding-window hit caps (order submits). State resets on restart, which is
// acceptable for this phase; the goal is to make online brute force and
// flooding impractical, not to be a distributed limiter.

interface FailBucket { fails: number[]; lockedUntil: number }
const failBuckets = new Map<string, FailBucket>();

export function isLocked(key: string): boolean {
  const b = failBuckets.get(key);
  return Boolean(b && b.lockedUntil > Date.now());
}

export function recordFailure(key: string, maxFails: number, windowMs: number, lockMs: number): void {
  const t = Date.now();
  const b = failBuckets.get(key) ?? { fails: [], lockedUntil: 0 };
  b.fails = b.fails.filter((x) => t - x < windowMs);
  b.fails.push(t);
  if (b.fails.length >= maxFails) { b.lockedUntil = t + lockMs; b.fails = []; }
  failBuckets.set(key, b);
}

export function clearFailures(key: string): void {
  failBuckets.delete(key);
}

const hitBuckets = new Map<string, number[]>();

// Returns true (and records the hit) when the caller is over the cap.
export function tooManyHits(key: string, max: number, windowMs: number): boolean {
  const t = Date.now();
  const arr = (hitBuckets.get(key) ?? []).filter((x) => t - x < windowMs);
  arr.push(t);
  hitBuckets.set(key, arr);
  return arr.length > max;
}

export function clearHits(key: string): void {
  hitBuckets.delete(key);
}

// Best-effort client identity. The app is reached directly over the tailnet
// (no reverse proxy in front), so this is a grouping hint for the limiter,
// not a trusted identity.
export function clientKey(req: { headers: Headers }): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim()
    || req.headers.get("x-real-ip")
    || "local";
}
