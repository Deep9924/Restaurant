/* Stored assistant-chat transcripts (localStorage): parsing and the
   inactivity expiry rule, kept pure so the rule is unit-testable.

   ONE expiry rule (2026-12-08): a stored conversation whose last
   activity — guest or assistant message — is more than 30 minutes
   old is discarded when the chat next loads or opens, and the server
   session is filed as ended with the timeout reason. This supersedes
   the old 7-day store TTL: the in-page check-in/auto-end only runs
   while the page is open, so a guest who closed the tab and came
   back an hour later otherwise found the old conversation (and its
   server session) still alive. Within 30 minutes a stored chat
   restores exactly as before. */

export const CHAT_INACTIVITY_EXPIRY_MS = 30 * 60 * 1000;

export interface StoredChat<T> {
  msgs: T[];
  /** When the last message (either side) landed. Legacy blobs carry
      only savedAt — which the old writer stamped on every persist,
      i.e. effectively the last message time — so it is the fallback. */
  lastActivityAt: number;
  /** True when the blob exists but its last activity is older than
      the expiry: the caller discards it and files the server end. */
  expired: boolean;
}

/** Parse a stored chat blob. Returns null when there is nothing
    usable stored (missing, corrupt, or not a message list). */
export function parseStoredChat<T>(raw: string | null, nowMs: number): StoredChat<T> | null {
  if (!raw) return null;
  let parsed: { savedAt?: unknown; lastActivityAt?: unknown; msgs?: unknown };
  try { parsed = JSON.parse(raw) as typeof parsed; } catch { return null; }
  if (!parsed || !Array.isArray(parsed.msgs)) return null;
  const lastActivityAt = typeof parsed.lastActivityAt === "number" && parsed.lastActivityAt > 0
    ? parsed.lastActivityAt
    : typeof parsed.savedAt === "number" ? parsed.savedAt : 0;
  return {
    msgs: parsed.msgs as T[],
    lastActivityAt,
    expired: lastActivityAt > 0 && nowMs - lastActivityAt > CHAT_INACTIVITY_EXPIRY_MS,
  };
}
