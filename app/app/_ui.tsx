"use client";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { WifiOff } from "lucide-react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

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

/* ---- Shared visual system: one button set, one input, one card.
   Pressed states are per colour family (active:bg-*), not just scale —
   the rule carried over from the user's other apps. ---- */
export const btnDark = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-stone-900 text-white text-sm font-medium transition duration-150 hover:bg-stone-800 active:bg-stone-700 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
export const btnOutline = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-white border border-stone-300 text-sm font-medium text-stone-800 transition duration-150 hover:border-stone-400 active:bg-stone-100 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
export const btnSm = "inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-lg text-sm font-medium transition duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100";
export const btnSmDark = `${btnSm} bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-700`;
export const btnSmOutline = `${btnSm} bg-white border border-stone-300 text-stone-800 hover:border-stone-400 active:bg-stone-100`;
export const btnSmGhost = `${btnSm} text-stone-500 hover:text-stone-800 hover:bg-stone-100 active:bg-stone-200`;
export const cardCls = "bg-white border border-stone-200 rounded-2xl shadow-[0_1px_2px_rgba(28,25,23,0.05)]";
export const inputCls = "w-full min-h-11 border border-stone-300 rounded-xl px-3.5 py-2.5 bg-white text-base text-stone-900 placeholder:text-stone-400 outline-none transition duration-150 focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10";
export const labelCls = "block text-sm font-medium text-stone-700 mb-1.5";
export const sectionTitleCls = "text-xs font-semibold uppercase tracking-[0.08em] text-stone-500";

/* ---- Icons: Lucide, re-exported under the names the screens already use ---- */
export { Check as IconCheck, Bell as IconBell, Clock as IconClock, TriangleAlert as IconAlert, ChevronRight as IconChevronRight } from "lucide-react";

/* ---- Toasts (Sonner): calm wording, deduped by message so rapid repeats
   update the one toast instead of stacking ---- */
export function notifySuccess(message: string, id?: string) { toast.success(message, { id: id ?? `ok:${message}` }); }

/* ---- Shared confirm dialogs (shadcn Dialog) ---- */
export const btnDanger = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-red-700 text-white text-sm font-medium transition duration-150 hover:bg-red-800 active:bg-red-900 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";

export function ConfirmDialog({ open, title, description, confirmLabel = "Confirm", danger = false, onConfirm, onClose, children }: {
  open: boolean; title: string; description?: string; confirmLabel?: string; danger?: boolean;
  onConfirm: () => void; onClose: () => void; children?: React.ReactNode;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        {children}
        <DialogFooter>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={danger ? btnDanger : btnDark} onClick={onConfirm}>{confirmLabel}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export function PinConfirmDialog({ open, title, description, confirmLabel = "Confirm", onSubmit, onClose }: {
  open: boolean; title: string; description?: string; confirmLabel?: string;
  onSubmit: (pin: string) => void; onClose: () => void;
}) {
  const [pin, setPin] = useState("");
  useEffect(() => { if (open) setPin(""); }, [open ]);
  return (
    <Dialog open={open} onOpenChange={(o) => { if (!o) onClose(); }}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          {description && <DialogDescription>{description}</DialogDescription>}
        </DialogHeader>
        <input type="password" inputMode="numeric" value={pin} autoFocus
          onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && pin) onSubmit(pin); }}
          className="w-full border border-stone-300 rounded-xl px-3 py-3 text-center text-2xl tracking-[0.5em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="••••" aria-label="Manager PIN" />
        <DialogFooter>
          <button type="button" className={btnOutline} onClick={onClose}>Cancel</button>
          <button type="button" className={btnDanger} disabled={!pin} onClick={() => onSubmit(pin)}>{confirmLabel}</button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/* ---- Loading skeletons ---- */
export function SkeletonRows({ rows = 3, dark = false }: { rows?: number; dark?: boolean }) {
  return (
    <div className="grid gap-3" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`${dark ? "skeleton-dark" : "skeleton"} h-24 w-full`} />
      ))}
    </div>
  );
}

export function usePoll(fn: () => void | Promise<unknown>, ms: number) {
  const ref = useRef(fn); ref.current = fn;
  useEffect(() => {
    const id = setInterval(() => {
      // A failed poll (network blip) must never surface as an unhandled
      // rejection or kill the interval — the next tick retries.
      try {
        const r = ref.current();
        if (r instanceof Promise) r.catch(() => { /* keep polling */ });
      } catch { /* keep polling */ }
    }, ms);
    return () => clearInterval(id);
  }, [ms]);
}

export function deviceId(): string {
  if (typeof window === "undefined") return "";
  let d = localStorage.getItem("tt_device");
  if (!d) {
    d = typeof crypto !== "undefined" && "randomUUID" in crypto
      ? `dev-${crypto.randomUUID().slice(0, 12)}`
      : `dev-${Math.random().toString(36).slice(2, 10)}`;
    localStorage.setItem("tt_device", d);
  }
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
      if (q.length > 0 && rest.length === 0) notifySuccess("Back online — queued changes synced", "queue-synced");
    };
    window.addEventListener("online", flush);
    window.addEventListener("offline", update);
    // Also retry the flush on a timer: an entry that failed replay used to
    // sit in the queue until the next offline→online transition.
    const id = setInterval(() => { update(); flush(); }, 5000);
    return () => { window.removeEventListener("online", flush); window.removeEventListener("offline", update); clearInterval(id); };
  }, []);
  if (online && count === 0) return null;
  return (
    <div className="sticky top-0 z-40 bg-amber-100 text-amber-900 text-sm px-4 py-2.5 border-b border-amber-200 flex items-center gap-2">
      <WifiOff className="w-4 h-4" />
      <span>{online ? `Back online — ${count} queued change${count === 1 ? "" : "s"} syncing…` : `Offline — changes will sync when you reconnect${count ? ` (${count} queued)` : ""}`}</span>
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
    <div className="min-h-screen flex items-center justify-center bg-[#f3efe9] p-4">
      <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.08)] p-6 sm:p-8 w-full max-w-xs animate-rise`}>
        <div className="w-10 h-10 rounded-xl bg-[#b3401e] text-white flex items-center justify-center font-display text-lg mb-4">E</div>
        <h1 className="font-display text-2xl mb-1">{title}</h1>
        <p className="text-sm text-stone-500 mb-5">Enter your staff PIN.</p>
        <input type="password" inputMode="numeric" value={pin} onChange={(e) => setPin(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && submit()}
          className="w-full border border-stone-300 rounded-xl px-3 py-3.5 text-center text-2xl tracking-[0.5em] bg-white outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" placeholder="••••" autoFocus />
        {err && <p className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mt-3">{err}</p>}
        <button onClick={submit} className={`${btnDark} w-full mt-4 min-h-12 text-base`}>Sign in</button>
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
  return min < 8 ? "bg-emerald-100 text-emerald-900" : min < 15 ? "bg-amber-100 text-amber-900" : "bg-red-100 text-red-900";
}
