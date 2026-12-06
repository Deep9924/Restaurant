"use client";

// Phase-1 offline queue for staff actions: if a POST fails (offline), the
// action is stored locally with a timestamp and replayed on reconnect.
export interface QueuedAction { id: string; url: string; body: unknown; queuedAt: number; label: string }
const QKEY = "tt_offline_queue";
export function loadQueue(): QueuedAction[] {
  try { return JSON.parse(localStorage.getItem(QKEY) ?? "[]"); } catch { return []; }
}
export function saveQueue(q: QueuedAction[]) { localStorage.setItem(QKEY, JSON.stringify(q)); }

export async function staffPost(body: unknown, label: string): Promise<{ ok: boolean; data: Record<string, unknown>; queued?: boolean }> {
  try {
    const res = await fetch("/api/staff", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    return { ok: res.ok, data };
  } catch {
    const q = loadQueue();
    q.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, url: "/api/staff", body, queuedAt: Date.now(), label });
    saveQueue(q);
    return { ok: true, data: {}, queued: true };
  }
}

export async function flushQueue(): Promise<{ attempted: number; remaining: number }> {
  const q = loadQueue();
  if (!navigator.onLine || !q.length) return { attempted: 0, remaining: q.length };
  const rest: QueuedAction[] = [];
  for (const a of q) {
    try {
      const res = await fetch(a.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a.body) });
      if (!res.ok) rest.push(a);
    } catch { rest.push(a); }
  }
  saveQueue(rest);
  return { attempted: q.length, remaining: rest.length };
}
