"use client";
import { useEffect, useRef, useState } from "react";

export const money = (c: number) => `$${(c / 100).toFixed(2)}`;

export function usePoll(fn: () => void, ms: number) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    const id = setInterval(() => ref.current(), ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function deviceId(): string {
  if (typeof window === "undefined") return "";
  let d = localStorage.getItem("tt_device");
  if (!d) { d = `dev-${Math.random().toString(36).slice(2, 10)}`; localStorage.setItem("tt_device", d); }
  return d;
}

// Phase-1 offline queue for staff actions: if a POST fails (offline), the
// action is stored locally with a timestamp and replayed on reconnect.
export interface QueuedAction { id: string; url: string; body: unknown; queuedAt: number; label: string }
const QKEY = "tt_offline_queue";
export function loadQueue(): QueuedAction[] {
  try { return JSON.parse(localStorage.getItem(QKEY) ?? "[]"); } catch { return []; }
}
function saveQueue(q: QueuedAction[]) { localStorage.setItem(QKEY, JSON.stringify(q)); }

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

export function OfflineBanner() {
  const [online, setOnline] = useState(true);
  const [count, setCount] = useState(0);
  useEffect(() => {
    const update = () => { setOnline(navigator.onLine); setCount(loadQueue().length); };
    update();
    const flush = async () => {
      update();
      const q = loadQueue();
      if (!navigator.onLine || !q.length) return;
      const rest: QueuedAction[] = [];
      for (const a of q) {
        try {
          const res = await fetch(a.url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(a.body) });
          if (!res.ok) rest.push(a);
        } catch { rest.push(a); }
      }
      saveQueue(rest); setCount(rest.length);
    };
    window.addEventListener("online", flush);
    window.addEventListener("offline", update);
    const id = setInterval(update, 3000);
    return () => { window.removeEventListener("online", flush); window.removeEventListener("offline", update); clearInterval(id); };
  }, []);
  if (online && count === 0) return null;
  return (
    <div className="sticky top-0 z-40 bg-amber-100 text-amber-900 text-sm px-4 py-2 border-b border-amber-200">
      {online ? `Back online — ${count} queued change${count === 1 ? "" : "s"} syncing…` : `Offline — changes will sync when you reconnect${count ? ` (${count} queued)` : ""}`}
    </div>
  );
}

export function PinLogin({ title, onDone }: { title: string; onDone: (staff: { name: string; role: string }) => void }) {
  const [pin, setPin] = useState(""); const [err, setErr] = useState("");
  const submit = async () => {
    setErr("");
    const res = await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pin }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(data.error ?? "Sign-in failed"); return; }
    onDone(data.staff);
  };
  return (
    <div className="min-h-screen flex items-center justify-center bg-stone-100 p-4">
      <div className="bg-white rounded-2xl shadow-sm border border-stone-200 p-6 w-full max-w-xs">
        <h1 className="font-display text-xl mb-1">{title}</h1>
        <p className="text-sm text-stone-500 mb-4">Enter your staff PIN.</p>
        <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full border border-stone-300 rounded-lg px-3 py-3 text-center text-2xl tracking-[0.5em]" placeholder="••••" autoFocus />
        {err && <p className="text-sm text-red-700 mt-2">{err}</p>}
        <button onClick={submit} className="w-full mt-4 bg-stone-900 text-white rounded-lg py-3 font-medium">Sign in</button>
      </div>
    </div>
  );
}

export function elapsed(from: number) {
  const s = Math.max(0, Math.floor((Date.now() - from) / 1000));
  const m = Math.floor(s / 60);
  return m > 0 ? `${m}m ${String(s % 60).padStart(2, "0")}s` : `${s}s`;
}
export function timerClass(from: number) {
  const min = (Date.now() - from) / 60000;
  return min < 8 ? "bg-emerald-100 text-emerald-800" : min < 15 ? "bg-amber-100 text-amber-800" : "bg-red-100 text-red-800";
}
