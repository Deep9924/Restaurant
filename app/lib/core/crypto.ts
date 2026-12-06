import { createHash, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";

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
