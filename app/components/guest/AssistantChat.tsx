"use client";
import { useEffect, useRef, useState } from "react";
import { Check, ChevronLeft, ChevronRight, Copy, Download, HandPlatter, MessageCircle, MoreVertical, Phone, RotateCcw, Send, Share2, Square, Star, X } from "lucide-react";
import { money } from "@/components/shared/format";
import { useAnyOverlayOpen } from "@/lib/client/overlay";
import { parseStoredChat, CHAT_INACTIVITY_EXPIRY_MS } from "@/lib/client/chat-store";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";

// Guest "Ask <Restaurant>" chat (scope §25). Presentation recipe (the
// user compared it to a polished chat): send → ~1s of three-dot typing
// indicator → the answer reveals TYPEWRITER-style, briskly — incoming
// tokens buffer and a 30ms ticker drains them at a steady cadence with
// catch-up acceleration, so a typical answer is fully revealed within
// ~2-3s instead of popping word-by-word at raw model speed. The
// server's `done` event is authoritative (it may carry a retried,
// rewritten reply); a stream that closes without `done` never leaves a
// fragment standing as the final answer — EXCEPT a user-stopped answer,
// which is intentional and marked "Stopped".
// The transcript persists in localStorage (per tenant + context) and
// restores on refresh — unless it has been inactive for more than 30
// minutes, in which case it is discarded on load/open and the server
// session is filed as ended (see lib/client/chat-store). "End chat"
// in the header menu clears it AND resets the server session (fresh
// rate-limit budget). "Export chat" offers Share / Download / Copy
// of the cleaned transcript.
interface Card { id: number; name: string; photoUrl: string; priceCents: number; regularPriceCents: number }
interface Msg { role: "user" | "assistant"; text: string; dishes?: Card[]; stopped?: boolean; failed?: boolean; checkin?: boolean; closing?: boolean }

const FALLBACK = "I can't answer right now — the menu search above can help, or ask our staff.";
const TIMEOUT_TEXT = "That took too long — try again.";
const GATE_MS = 950;        // typing-indicator beat before the reveal starts
const HANG_MS = 12000;      // no stream event for this long = hung generation
const STORE_CAP = 50;       // persisted messages kept
// Return expiry (the operative storage rule, lib/client/chat-store):
// a stored conversation inactive for more than 30 minutes is
// discarded on load/open and its server session filed as ended —
// the in-page flow below only runs while the page is open, so a
// closed tab otherwise left the old chat alive indefinitely.
// Inactivity flow (while the page IS open): 3 quiet minutes after
// the last settled answer → a local check-in message (never sent to
// the model, never counted against the guest's message budget); 2
// more quiet minutes — or an "I'm good" tap — → a closing line,
// then the same reset as End chat.
const CHECKIN_TEXT = "Still need a hand with anything?";
const CLOSING_TEXT = "Ending this chat for now — tap Ask anytime to start again.";
const CHECKIN_AFTER_MS = 180_000;
const AUTOEND_AFTER_MS = 120_000;
const CLOSING_BEAT_MS = 2600;
const fastTimers = () => { try { return window.localStorage.getItem("tt_chat_test_timers") === "1"; } catch { return false; } };
const endsWithPunct = (t: string) => /[.!?…]["')\]]?$/.test(t.trim());

export default function AssistantChat({ restaurantName, brand, scopeParam, onPick, raised = false, raisedLg = false, persistKey, clearOnKeyChange = false }: {
  restaurantName: string;
  brand: string;
  scopeParam: string; // "t=<table token>" or "s=<slug>" or "" (host tenant)
  onPick: (id: number) => void;
  /** True while the bottom cart bar is on screen — the button docks
      above it (bar height + 12px gap) instead of at the page bottom.
      raisedLg covers layouts where the bar also shows at lg widths
      (guest page, embed); the website's lg layout uses a side panel,
      so there the button drops back down at lg. */
  raised?: boolean;
  raisedLg?: boolean;
  /** localStorage identity for the transcript: per tenant + context
      (website: per-tenant browser key; dine-in: per table SESSION id,
      so a closed session's chat can never leak into the next one). */
  persistKey?: string;
  /** Dine-in: when the key changes (session closed → new session),
      the previous key's transcript is deleted, not just orphaned. */
  clearOnKeyChange?: boolean;
}) {
  const [open, setOpen] = useState(false);
  // The floating button stays out of the way while ANY other sheet,
  // dialog or popup is open (item sheet, cart sheet, checkout flow —
  // all registered in the shared overlay signal) and returns when the
  // last one closes. This chat's own sheet counts too, but the button
  // is already unmounted then via `open`.
  const overlayOpen = useAnyOverlayOpen();
  // The sheet is the app's SHARED vaul Drawer (the same component the
  // item/cart sheets use): full-bleed bottom-anchored, swipe-down to
  // dismiss, X to close, and vaul owns the background scroll lock for
  // the sheet's whole life including its exit animation.
  const storeKey = persistKey ? `tt_chat_${persistKey}` : null;
  // Return-expiry bookkeeping: when the last message (either side)
  // landed, the message list as last persisted/restored (identity —
  // a NEW list means real message activity, a re-render does not),
  // and whether the stored chat was already stale at load (its
  // server end is filed by the mount effect below).
  const activityRef = useRef(0);
  const snapshotRef = useRef<Msg[] | null>(null);
  const expiredRef = useRef(false);
  const [msgs, setMsgs] = useState<Msg[]>(() => {
    if (!storeKey || typeof window === "undefined") return [];
    try {
      const stored = parseStoredChat<Msg>(window.localStorage.getItem(storeKey), Date.now());
      if (!stored) return [];
      if (stored.expired) {
        // Stale on return: discard locally now; the mount effect
        // files the server session's end (timeout reason, no end
        // screen — the same as an in-page timeout end).
        window.localStorage.removeItem(storeKey);
        expiredRef.current = true;
        return [];
      }
      const restored = stored.msgs.filter((m) => m && (m.role === "user" || m.role === "assistant") && typeof m.text === "string").slice(-STORE_CAP);
      activityRef.current = stored.lastActivityAt;
      snapshotRef.current = restored;
      return restored;
    } catch { return []; }
  });
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const [menuView, setMenuView] = useState<null | "main" | "export">(null);
  const [staffOpen, setStaffOpen] = useState(false);
  const [confirmEnd, setConfirmEnd] = useState(false);
  const [copied, setCopied] = useState(false);
  // End-of-chat END SCREEN: when the guest ends the chat themselves
  // (menu End chat, or "I'm good" at the check-in), the conversation
  // is replaced by this screen — feedback (stars + optional
  // suggestion) and Export together — and Done/Skip performs the
  // actual end + reset. The idle timeout auto-end never shows it.
  const [endView, setEndView] = useState<null | "rate" | "thanks">(null);
  const [rating, setRating] = useState(0);
  const [suggestion, setSuggestion] = useState("");
  // Human escape hatch + limit state: "Talk to staff" lives in the
  // header menu at all times; hitting a rate limit raises the same
  // path in-line instead of a dead end.
  const [limitHit, setLimitHit] = useState(false);
  const [staffState, setStaffState] = useState<null | { called?: boolean; phone?: string; address?: string; error?: string }>(null);
  const dineIn = new URLSearchParams(scopeParam).has("t");
  // Inactivity state machine: idle → waiting (clock running since the
  // last settled answer) → checkin (check-in posted, second clock) →
  // ending (closing line on screen, brief beat, then reset).
  const [phase, setPhase] = useState<"idle" | "waiting" | "checkin" | "ending">("idle");
  const inactivityRef = useRef<number | null>(null);
  // The closing line's beat before the reset runs on its OWN timer:
  // the arming effect below clears inactivityRef on every transcript
  // change — including the closing message itself landing — so a
  // shared ref would cancel the reset it is counting down to.
  const beatRef = useRef<number | null>(null);
  const openRef = useRef(open); openRef.current = open;
  const listRef = useRef<HTMLDivElement | null>(null);
  const prevKeyRef = useRef(storeKey);
  const confirmTimerRef = useRef<number | null>(null);

  // Typewriter + stream-control state (refs — the ticker and watchdog
  // run outside React's render cycle and publish through setMsgs).
  const bufRef = useRef("");                          // received, not yet revealed
  const shownRef = useRef("");                        // revealed so far
  const finalRef = useRef<{ reply: string; dishes: Card[] } | null>(null);
  const tickerRef = useRef<number | null>(null);
  const gateAtRef = useRef(0);                        // reveal may start at/after this time
  const lastEventRef = useRef(0);                     // last NDJSON event time (hang watchdog)
  const watchdogRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const haltRef = useRef<null | "user" | "timeout" | "silent">(null);
  const busyRef = useRef(false);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs, open]);

  // Persist settled transcripts (never mid-stream partials). The
  // blob carries lastActivityAt — the moment the last message
  // landed — which drives the 30-minute return expiry. It advances
  // ONLY when the message list itself changes (a new array), never
  // on a mere restore or re-render, so opening the page cannot keep
  // a dead conversation alive.
  useEffect(() => {
    if (!storeKey || busy) return;
    try {
      if (msgs.length === 0) { window.localStorage.removeItem(storeKey); snapshotRef.current = msgs; return; }
      if (msgs !== snapshotRef.current) { activityRef.current = Date.now(); snapshotRef.current = msgs; }
      window.localStorage.setItem(storeKey, JSON.stringify({ savedAt: Date.now(), lastActivityAt: activityRef.current, msgs: msgs.slice(-STORE_CAP) }));
    } catch { /* private mode / quota — chat just won't persist */ }
  }, [msgs, busy, storeKey]);

  // Context switch (dine-in session closed → a new one opened): load
  // the new key's transcript; with clearOnKeyChange the old session's
  // transcript is deleted outright. The same 30-minute return expiry
  // applies to the newly selected context's stored chat.
  useEffect(() => {
    if (prevKeyRef.current === storeKey) return;
    const prev = prevKeyRef.current;
    prevKeyRef.current = storeKey;
    if (clearOnKeyChange && prev) { try { window.localStorage.removeItem(prev); } catch { /* ignore */ } }
    if (!storeKey) { setMsgs([]); snapshotRef.current = []; activityRef.current = 0; return; }
    try {
      const stored = parseStoredChat<Msg>(window.localStorage.getItem(storeKey), Date.now());
      if (stored?.expired) {
        window.localStorage.removeItem(storeKey);
        activityRef.current = 0;
        snapshotRef.current = [];
        setMsgs([]);
        void fileServerEnd("auto");
        return;
      }
      const restored = stored && Array.isArray(stored.msgs) ? stored.msgs.slice(-STORE_CAP) : [];
      activityRef.current = stored?.lastActivityAt ?? 0;
      snapshotRef.current = restored;
      setMsgs(restored);
    } catch { setMsgs([]); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storeKey, clearOnKeyChange]);

  // A stored chat that was already stale at load was discarded by
  // the initializer; file its server end once, here (fire-and-
  // forget, the timeout reason, no end screen — exactly the
  // in-page timeout end, just triggered by returning too late).
  const filedRef = useRef(false);
  useEffect(() => {
    if (filedRef.current) return;
    filedRef.current = true;
    if (expiredRef.current) { expiredRef.current = false; void fileServerEnd("auto"); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => () => {
    if (tickerRef.current) window.clearInterval(tickerRef.current);
    if (watchdogRef.current) window.clearInterval(watchdogRef.current);
    if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    if (inactivityRef.current) window.clearTimeout(inactivityRef.current);
    if (beatRef.current) window.clearTimeout(beatRef.current);
  }, []);

  /* ---- Inactivity flow ---- */
  const clearInactivity = () => {
    if (inactivityRef.current) { window.clearTimeout(inactivityRef.current); inactivityRef.current = null; }
  };
  const clearBeat = () => {
    if (beatRef.current) { window.clearTimeout(beatRef.current); beatRef.current = null; }
  };

  const postCheckin = () => {
    if (busyRef.current) return;
    setMsgs((cur) => [...cur, { role: "assistant", text: CHECKIN_TEXT, checkin: true }]);
    setPhase("checkin");
  };

  /** Auto-end: with the sheet open, the closing line gets a brief
      moment on screen before the reset; with it closed, the reset is
      silent — the next open starts fresh either way. */
  const beginAutoEnd = () => {
    clearInactivity();
    clearBeat();
    if (!openRef.current) { setPhase("idle"); void endChat({ reason: "auto" }); return; }
    setMsgs((cur) => [...cur, { role: "assistant", text: CLOSING_TEXT, closing: true }]);
    setPhase("ending");
    beatRef.current = window.setTimeout(() => { setPhase("idle"); void endChat({ reason: "auto" }); }, CLOSING_BEAT_MS);
  };

  const resolveCheckin = () => setPhase("waiting");

  // A settled assistant answer starts the inactivity clock.
  useEffect(() => {
    if (busy || phase !== "idle" || endView) return;
    const last = msgs[msgs.length - 1];
    if (last && last.role === "assistant" && !last.checkin && !last.closing) setPhase("waiting");
  }, [busy, msgs, phase, endView]);

  // Arm the clock from the settled state. It never runs while a
  // generation is in flight, and any change to the transcript or
  // phase re-arms it — so every guest message or tap pushes the
  // check-in out by a full interval.
  useEffect(() => {
    clearInactivity();
    if (busy || phase === "idle" || phase === "ending" || endView) return;
    const last = msgs[msgs.length - 1];
    if (!last || last.role !== "assistant" || last.closing) return;
    const fast = fastTimers();
    if (phase === "waiting") {
      inactivityRef.current = window.setTimeout(postCheckin, fast ? 20_000 : CHECKIN_AFTER_MS);
    } else if (phase === "checkin") {
      inactivityRef.current = window.setTimeout(beginAutoEnd, fast ? 10_000 : AUTOEND_AFTER_MS);
    }
    return clearInactivity;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, busy, phase, endView]);

  const setLast = (patch: Partial<Msg>) =>
    setMsgs((cur) => cur.map((m, i) => (i === cur.length - 1 ? { ...m, ...patch } : m)));

  const stopTicker = () => {
    if (tickerRef.current) { window.clearInterval(tickerRef.current); tickerRef.current = null; }
  };
  const stopWatchdog = () => {
    if (watchdogRef.current) { window.clearInterval(watchdogRef.current); watchdogRef.current = null; }
  };
  const finishBusy = () => { busyRef.current = false; setBusy(false); stopWatchdog(); };

  const startTicker = () => {
    if (tickerRef.current) return;
    tickerRef.current = window.setInterval(() => {
      // The typing-indicator beat: nothing reveals until ~1s after the
      // send AND the first token has actually arrived.
      if (Date.now() < gateAtRef.current) return;
      const buf = bufRef.current;
      if (!buf) {
        if (finalRef.current) {
          const f = finalRef.current;
          finalRef.current = null;
          stopTicker();
          setLast({ text: f.reply, dishes: f.dishes, failed: false });
          finishBusy();
        }
        return;
      }
      // Brisk, steady cadence with catch-up: at least 2 chars per 30ms
      // tick, an twelfth of the backlog when it grows, capped at 10 —
      // a typical answer lands in ~2-3s, never a word-pop.
      const n = Math.min(buf.length, Math.max(2, Math.ceil(buf.length / 12)), 10);
      shownRef.current += buf.slice(0, n);
      bufRef.current = buf.slice(n);
      setLast({ text: shownRef.current });
    }, 30);
  };

  /** Cancel the in-flight exchange. kind "user" keeps the partial text
      marked Stopped; "timeout" replaces it with the took-too-long
      line; "silent" leaves state for the caller to reset (End chat). */
  const haltExchange = (kind: "user" | "timeout" | "silent") => {
    haltRef.current = kind;
    abortRef.current?.abort();
    stopTicker();
    stopWatchdog();
    if (kind === "user") {
      const received = shownRef.current + bufRef.current;
      bufRef.current = ""; finalRef.current = null;
      setLast({ text: received, stopped: true });
    } else if (kind === "timeout") {
      bufRef.current = ""; finalRef.current = null;
      setLast({ text: TIMEOUT_TEXT, failed: true });
    }
    busyRef.current = false;
    setBusy(false);
  };

  async function startExchange(history: Msg[]) {
    setMsgs([...history, { role: "assistant", text: "" }]);
    busyRef.current = true;
    setBusy(true);
    bufRef.current = ""; shownRef.current = ""; finalRef.current = null;
    haltRef.current = null;
    gateAtRef.current = Date.now() + GATE_MS;
    lastEventRef.current = Date.now();
    const ac = new AbortController();
    abortRef.current = ac;
    startTicker();
    watchdogRef.current = window.setInterval(() => {
      if (busyRef.current && Date.now() - lastEventRef.current > HANG_MS) haltExchange("timeout");
    }, 1000);
    let sawDone = false;
    let streamed = "";
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        signal: ac.signal,
        body: JSON.stringify({ ...Object.fromEntries(new URLSearchParams(scopeParam)), messages: history.filter((m) => !m.checkin && !m.closing).map((m) => ({ role: m.role, text: m.text })) }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { error?: string; limit?: boolean };
        stopTicker();
        if (j.limit) setLimitHit(true);
        setLast({ text: res.status === 429 || res.status === 503 ? (j.error ?? FALLBACK) : FALLBACK, failed: true });
        finishBusy();
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as { t: string; s?: string; reply?: string; dishes?: Card[]; error?: string };
          lastEventRef.current = Date.now();
          if (ev.t === "tok") {
            streamed += ev.s ?? "";
            bufRef.current += ev.s ?? "";
          } else if (ev.t === "done") {
            sawDone = true;
            const reply = ev.reply ?? streamed;
            // Reconcile: if the authoritative reply extends what
            // streamed, just queue the remainder; if it differs (a
            // server retry rewrote it), restart the reveal from it.
            const received = shownRef.current + bufRef.current;
            if (reply.startsWith(received)) {
              bufRef.current = reply.slice(received.length);
            } else {
              shownRef.current = ""; bufRef.current = reply;
              setLast({ text: "" });
            }
            finalRef.current = { reply, dishes: ev.dishes ?? [] };
          } else if (ev.t === "err") {
            sawDone = true;
            stopTicker();
            bufRef.current = ""; finalRef.current = null;
            setLast({ text: ev.error ?? FALLBACK, failed: true });
            finishBusy();
          }
        }
      }
      if (!sawDone && !haltRef.current) {
        // Stream closed early (network cut, proxy timeout): whatever
        // partial text arrived is NOT a finished answer. A complete,
        // punctuated reply may stand; a fragment is replaced.
        stopTicker();
        const received = shownRef.current + bufRef.current;
        bufRef.current = ""; finalRef.current = null;
        if (received && endsWithPunct(received)) setLast({ text: received });
        else setLast({ text: FALLBACK, failed: true });
        finishBusy();
      }
    } catch {
      // Our own Stop/timeout aborts land here too — haltExchange has
      // already settled the message in that case; leave it alone.
      if (!haltRef.current) {
        stopTicker();
        setLast({ text: FALLBACK, failed: true });
        finishBusy();
      }
    }
  }

  function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    clearInactivity();
    clearBeat();
    setPhase("idle");
    void startExchange([...msgs, { role: "user", text }]);
  }

  /** Regenerate the answer at index i (an assistant message): the same
      guest message is re-asked and the old answer is replaced — one
      copy, never a duplicate thread. */
  function retry(i: number) {
    if (busy) return;
    const history = msgs.slice(0, i);
    if (!history.length || history[history.length - 1].role !== "user") return;
    clearInactivity();
    clearBeat();
    setPhase("idle");
    void startExchange(history);
  }

  const scopeBody = () => Object.fromEntries(new URLSearchParams(scopeParam));

  /** File the server-side end of the current visitor session: close
      the transcript (feedback rides along), rotate the session and
      clear its rate-limit bucket, so the next chat starts with a
      fresh budget and no carried context. Fail-soft by design — the
      local reset is the guest-visible truth, and the server rotates
      on the next ask regardless. */
  async function fileServerEnd(reason: string, opts?: { rating?: number; comment?: string }) {
    try {
      await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...scopeBody(), action: "end", endReason: reason,
          ...(opts?.rating ? { rating: opts.rating } : {}),
          ...(opts?.comment ? { feedback: opts.comment } : {}),
        }),
      });
    } catch { /* the local reset already happened; server rotates on next ask anyway */ }
  }

  async function endChat(opts?: { reason?: string; rating?: number; comment?: string }) {
    clearInactivity();
    clearBeat();
    setPhase("idle");
    if (busy) haltExchange("silent");
    if (storeKey) { try { window.localStorage.removeItem(storeKey); } catch { /* ignore */ } }
    setMsgs([]);
    setMenuView(null);
    setConfirmEnd(false);
    setLimitHit(false);
    setStaffState(null);
    setStaffOpen(false);
    await fileServerEnd(opts?.reason ?? "manual", opts);
  }

  /** Guest-initiated end → the END SCREEN replaces the conversation
      (feedback + export together); Done/Skip runs the real end. */
  const openEndScreen = () => {
    clearInactivity();
    clearBeat();
    setPhase("idle");
    if (busy) haltExchange("silent");
    setMenuView(null);
    setConfirmEnd(false);
    setRating(0);
    setSuggestion("");
    setEndView("rate");
  };

  const finishEndScreen = (withFeedback: boolean) => {
    const fb = withFeedback ? { rating: rating || undefined, comment: suggestion.trim() || undefined } : {};
    setEndView(null);
    void endChat({ reason: "manual", ...fb });
    setOpen(false);
  };

  /** Talk to staff: dine-in raises a waiter call on this table's open
      session; website returns the restaurant's phone/address to show. */
  const callStaff = async () => {
    setStaffState({});
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...scopeBody(), action: "staff" }),
      });
      const j = (await res.json().catch(() => ({}))) as { called?: boolean; phone?: string; address?: string; error?: string };
      if (j.called) setStaffState({ called: true });
      else if (j.error) setStaffState({ error: j.error });
      else setStaffState({ phone: j.phone ?? "", address: j.address ?? "" });
    } catch { setStaffState({ error: "Could not reach the restaurant — please ask a staff member in person." }); }
  };

  const armEnd = () => {
    setConfirmEnd(true);
    if (confirmTimerRef.current) window.clearTimeout(confirmTimerRef.current);
    confirmTimerRef.current = window.setTimeout(() => setConfirmEnd(false), 3000);
  };

  /** Plain-text transcript from the CLEANED message model — names and
      prices exactly as the dish cards showed them; no ids, no control
      text (the server's dish markers never reach the client model). */
  function transcriptText(): string {
    const lines: string[] = [
      `${restaurantName} — menu assistant chat`,
      new Date().toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" }),
      "",
    ];
    for (const m of msgs) {
      lines.push(`${m.role === "user" ? "Guest" : "Assistant"}: ${m.text}${m.stopped ? " (stopped)" : ""}`);
      for (const d of m.dishes ?? []) lines.push(`  Recommended: ${d.name} — ${money(d.priceCents)}`);
    }
    return lines.join("\n");
  }

  const copyTranscript = async (): Promise<boolean> => {
    try {
      await navigator.clipboard.writeText(transcriptText());
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
      return true;
    } catch { return false; }
  };

  const shareTranscript = async () => {
    const text = transcriptText();
    if (typeof navigator !== "undefined" && "share" in navigator) {
      try { await navigator.share({ title: `${restaurantName} — menu assistant chat`, text }); return; }
      catch (e) { if ((e as Error)?.name === "AbortError") return; /* fall through to copy */ }
    }
    await copyTranscript();
  };

  const downloadTranscript = () => {
    const slug = restaurantName.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "restaurant";
    const blob = new Blob([transcriptText()], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug}-chat-${new Date().toISOString().slice(0, 10)}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const menuBtnCls = "w-full flex items-center gap-2.5 px-3 min-h-11 text-sm text-left active:bg-stone-100 disabled:opacity-40 disabled:pointer-events-none";

  return (
    <>
      {!open && !overlayOpen && (
        <button onClick={() => {
          // Return expiry at open time too: this page may have sat
          // open past the 30 minutes since the last message — end
          // the stale chat silently (no end screen, same as the
          // in-page timeout end) before the sheet rises.
          if (msgs.length > 0 && activityRef.current > 0 && Date.now() - activityRef.current > CHAT_INACTIVITY_EXPIRY_MS) void endChat({ reason: "auto" });
          setOpen(true);
        }}
          className={`fixed right-4 z-40 h-[54px] w-[54px] rounded-full flex items-center justify-center bg-white/55 backdrop-blur-md backdrop-saturate-150 border border-white/60 ring-1 ring-stone-900/5 shadow-[0_8px_28px_rgba(28,25,23,0.22)] transition active:scale-95 ${raised
            ? raisedLg
              ? "bottom-[calc(76px+max(0.75rem,env(safe-area-inset-bottom)))]"
              : "bottom-[calc(1rem+env(safe-area-inset-bottom))] max-lg:bottom-[calc(76px+max(0.75rem,env(safe-area-inset-bottom)))]"
            : "bottom-[calc(1rem+env(safe-area-inset-bottom))]"}`}
          style={{ color: brand }} title={`Ask ${restaurantName}`} aria-label={`Ask ${restaurantName}`}>
          <MessageCircle size={27} />
        </button>
      )}
      {/* repositionInputs OFF for the chat sheet: vaul's keyboard
          handler sets an inline `bottom` offset equal to the keyboard
          height, but Android Chrome already shrinks the layout
          viewport (and this sheet is sized in dvh), so the offset
          double-counts and the sheet ends up floating toward the top
          with dead space under the composer. With it off, the sheet
          stays flush to the bottom edge where bottom-0 + 88dvh put
          it, in both mounts (guest menu, website, embed). */}
      <Drawer open={open} onOpenChange={(o) => setOpen(o)} repositionInputs={false}>
        <DrawerContent className="mx-auto w-full max-w-md h-[88dvh] max-h-[88dvh] overflow-hidden rounded-t-3xl bg-white" aria-label={`Ask ${restaurantName}`}>
          <DrawerTitle className="sr-only">Ask {restaurantName}</DrawerTitle>
          <DrawerDescription className="sr-only">Chat with the menu assistant for {restaurantName}.</DrawerDescription>
          <div className="relative flex items-center gap-2 px-3.5 py-2.5 text-white shrink-0" style={{ background: brand }}>
            <MessageCircle size={16} />
            <p className="font-semibold text-[13px] flex-1">Ask {restaurantName}</p>
            <button onClick={() => { setMenuView((v) => (v ? null : "main")); setConfirmEnd(false); }} className="min-h-11 min-w-11 -my-1 flex items-center justify-center rounded-full active:bg-white/20" aria-label="Chat options" aria-expanded={menuView !== null}><MoreVertical size={17} /></button>
            <button onClick={() => { if (endView) finishEndScreen(endView === "thanks"); else setOpen(false); }} className="min-h-11 min-w-11 -my-1 flex items-center justify-center rounded-full active:bg-white/20" aria-label="Close assistant"><X size={17} /></button>
            {menuView && (
              <>
                <button className="absolute left-0 right-0 top-full h-[100dvh] cursor-default" aria-hidden="true" tabIndex={-1} onClick={() => setMenuView(null)} />
                <div className="absolute right-2 top-full mt-1.5 z-10 w-52 rounded-xl bg-white text-stone-800 shadow-xl border border-stone-200 py-1 overflow-hidden">
                  {menuView === "main" ? (
                    <>
                      <button onClick={() => { setMenuView(null); setStaffOpen(true); if (!dineIn) void callStaff(); }} className={menuBtnCls}><HandPlatter size={15} /> Talk to staff</button>
                      <button disabled={msgs.length === 0} onClick={() => setMenuView("export")} className={menuBtnCls}>Export chat</button>
                      <button disabled={msgs.length === 0}
                        onClick={() => { if (confirmEnd) { setMenuView(null); openEndScreen(); } else armEnd(); }}
                        className={`${menuBtnCls} ${confirmEnd ? "text-red-700 font-semibold" : "text-red-700"}`}>
                        {confirmEnd ? "Tap again to confirm" : "End chat"}
                      </button>
                    </>
                  ) : (
                    <>
                      <button onClick={() => setMenuView("main")} className={menuBtnCls}><ChevronLeft size={15} /> Back</button>
                      <button onClick={() => void shareTranscript()} className={menuBtnCls}><Share2 size={15} /> Share</button>
                      <button onClick={downloadTranscript} className={menuBtnCls}><Download size={15} /> Download .txt</button>
                      <button onClick={() => void copyTranscript()} className={menuBtnCls}>
                        {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />} {copied ? "Copied" : "Copy transcript"}
                      </button>
                    </>
                  )}
                </div>
              </>
            )}
          </div>
          {endView ? (
            /* END SCREEN: replaces the conversation wholesale (the
               chat is over — it is not a card inside the scroll).
               Feedback + Export live together here; Done/Skip runs
               the real end + reset via finishEndScreen. */
            <div className="flex-1 overflow-y-auto overscroll-contain px-4 pt-6 pb-4 min-h-0">
              {endView === "thanks" ? (
                <div className="text-center pt-8">
                  <p className="font-display text-[22px] leading-tight">Thanks for the feedback</p>
                  <p className="text-sm text-stone-500 mt-1.5">It&rsquo;s saved with this chat for the restaurant to read.</p>
                </div>
              ) : (
                <>
                  <p className="font-display text-[22px] leading-tight text-center">How helpful was this chat?</p>
                  <div className="flex justify-center gap-1 mt-3" role="radiogroup" aria-label="Rate this chat">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n} star${n > 1 ? "s" : ""}`}
                        onClick={() => setRating(n)} className="min-h-11 min-w-11 flex items-center justify-center rounded-full active:bg-stone-100">
                        <Star size={30} className={n <= rating ? "fill-amber-400 text-amber-400" : "text-stone-300"} />
                      </button>
                    ))}
                  </div>
                  <input value={suggestion} onChange={(e) => setSuggestion(e.target.value)} maxLength={300}
                    placeholder="Anything we should do better? (optional)" aria-label="Suggestion (optional)"
                    className="w-full mt-3 min-h-11 rounded-full border border-stone-300 px-4 text-base outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10" />
                  <div className="flex gap-2 mt-4">
                    <button type="button" onClick={() => finishEndScreen(false)} className="flex-1 min-h-12 rounded-full border border-stone-300 text-[15px] font-medium text-stone-700 active:bg-stone-100">Skip</button>
                    <button type="button" disabled={!rating && !suggestion.trim()} onClick={() => setEndView("thanks")}
                      className="flex-1 min-h-12 rounded-full text-[15px] font-semibold text-white disabled:opacity-40 active:brightness-90" style={{ background: brand }}>Submit</button>
                  </div>
                </>
              )}
              <div className="mt-8 border-t border-stone-200 pt-4">
                <p className="text-sm font-medium">Export this chat</p>
                <div className="flex gap-2 mt-2.5">
                  <button type="button" onClick={() => void shareTranscript()} className="flex-1 min-h-11 rounded-full border border-stone-300 text-sm font-medium inline-flex items-center justify-center gap-1.5 active:bg-stone-100"><Share2 size={15} /> Share</button>
                  <button type="button" onClick={downloadTranscript} className="flex-1 min-h-11 rounded-full border border-stone-300 text-sm font-medium inline-flex items-center justify-center gap-1.5 active:bg-stone-100"><Download size={15} /> Download</button>
                  <button type="button" onClick={() => void copyTranscript()} className="flex-1 min-h-11 rounded-full border border-stone-300 text-sm font-medium inline-flex items-center justify-center gap-1.5 active:bg-stone-100">
                    {copied ? <Check size={15} className="text-emerald-600" /> : <Copy size={15} />} {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
              {endView === "thanks" && (
                <button type="button" onClick={() => finishEndScreen(true)} className="w-full mt-6 min-h-12 rounded-full text-[15px] font-semibold text-white active:brightness-90" style={{ background: brand }}>Done</button>
              )}
            </div>
          ) : (
          <>
          <div ref={listRef} className="flex-1 overflow-y-auto overscroll-contain px-3 pt-4 pb-3 space-y-2 min-h-0">
            {msgs.length === 0 && (
              <p className="text-[13px] leading-normal text-stone-500">Ask about dishes, prices, today's specials, or allergens. Answers come from this restaurant's menu.</p>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 text-white px-3 py-1.5" : "max-w-[95%] px-0.5 py-0.5"}>
                  {m.role === "assistant" && busy && i === msgs.length - 1 && m.text === "" ? (
                    <span className="inline-flex items-center gap-1 py-2" role="status" aria-label="Assistant is typing">
                      {[0, 1, 2].map((d) => (
                        <span key={d} className="h-1.5 w-1.5 rounded-full bg-stone-400 animate-bounce" style={{ animationDelay: `${d * 0.16}s` }} />
                      ))}
                    </span>
                  ) : (
                    <p className="text-[15px] leading-[1.5] whitespace-pre-wrap">{m.text}</p>
                  )}
                  {m.dishes && m.dishes.length > 0 && (
                    <div className="mt-2 flex flex-col items-start gap-1.5">
                      {m.dishes.map((d) => (
                        /* Recommendation card: content-hugging (never
                           a wide banner), 76px thumbnail, name up to 2
                           lines then ellipsis, price on its own line
                           under the name — no other text lines. The
                           WHOLE card is the tap target; a small
                           chevron hugs the content group's right edge. */
                        <button key={d.id} onClick={() => { clearInactivity(); clearBeat(); setPhase("idle"); onPick(d.id); }} className="inline-flex items-center gap-3 max-w-full bg-white border border-stone-200 rounded-2xl p-2.5 pr-3 text-left shadow-sm active:bg-stone-50 min-h-11">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={d.photoUrl} alt="" className="w-[76px] h-[76px] rounded-xl object-cover shrink-0" loading="lazy" />
                          <span className="min-w-0">
                            <span className="block text-[15px] font-medium leading-snug line-clamp-2">{d.name}</span>
                            <span className="block text-sm mt-0.5">
                              {d.regularPriceCents > d.priceCents && <span className="text-stone-400 line-through mr-1.5">{money(d.regularPriceCents)}</span>}
                              <span className={d.regularPriceCents > d.priceCents ? "text-red-700 font-semibold" : "text-stone-600"}>{money(d.priceCents)}</span>
                            </span>
                          </span>
                          <ChevronRight size={16} className="text-stone-400 shrink-0" />
                        </button>
                      ))}
                    </div>
                  )}
                  {m.stopped && <span className="block mt-1 text-xs text-stone-400">Stopped</span>}
                  {/* Try again lives ONLY under the most recent
                      assistant message: a quiet "regenerate" for a
                      good answer, a clearer action for a failure. */}
                  {m.role === "assistant" && !busy && !m.checkin && !m.closing && i === msgs.length - 1 && (
                    <button onClick={() => retry(i)} className={`inline-flex items-center gap-1 min-h-11 px-2 -ml-2 -my-2 text-xs active:text-stone-800 ${m.failed ? "text-stone-600 font-medium" : "text-stone-400"}`} aria-label="Try again">
                      <RotateCcw size={12} /> Try again
                    </button>
                  )}
                  {/* Inactivity check-in actions: quiet chips under the
                      check-in line, only while it's the live state —
                      a restored transcript shows the line without
                      buttons. Either tap resolves the state machine:
                      End runs the auto-end; Keep chatting re-arms the
                      full 3-minute clock. */}
                  {m.checkin && phase === "checkin" && i === msgs.length - 1 && (
                    <div className="mt-2 flex flex-wrap gap-1.5">
                      <button onClick={openEndScreen} className="min-h-11 px-3.5 rounded-full text-sm font-medium text-white transition active:brightness-90" style={{ background: brand }}>
                        I&rsquo;m good — end chat
                      </button>
                      <button onClick={resolveCheckin} className="min-h-11 px-3.5 rounded-full text-sm font-medium border border-stone-300 text-stone-700 transition active:bg-stone-100">
                        Keep chatting
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          {/* Limit banner: hitting a rate limit raises the human path
              in-line — never a dead end. */}
          {limitHit && !staffOpen && (
            <div className="shrink-0 px-3 pt-2.5">
              <div className="rounded-xl bg-amber-50 border border-amber-200 px-3 py-2.5 flex items-center gap-2">
                <p className="text-[13px] leading-snug flex-1">You&rsquo;ve hit the chat limit for now — staff can help from here.</p>
                <button type="button" onClick={() => { setStaffOpen(true); if (!dineIn) void callStaff(); }}
                  className="shrink-0 min-h-11 px-3.5 rounded-full text-sm font-semibold text-white active:brightness-90" style={{ background: brand }}>Talk to staff</button>
              </div>
            </div>
          )}
          {/* Talk to staff panel: dine-in raises a real waiter call on
              this table's session; website shows the restaurant's
              phone (tap to call) or address. */}
          {staffOpen && (
            <div className="shrink-0 px-3 pt-2.5">
              <div className="rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-3">
                <div className="flex items-center gap-2">
                  <HandPlatter size={16} className="text-stone-500" />
                  <p className="text-sm font-semibold flex-1">Talk to staff</p>
                  <button type="button" onClick={() => setStaffOpen(false)} className="min-h-11 min-w-11 -my-1 flex items-center justify-center rounded-full text-stone-500 active:bg-stone-200/70" aria-label="Close staff panel"><X size={16} /></button>
                </div>
                {dineIn ? (
                  staffState?.called ? (
                    <p className="text-sm text-stone-600 mt-1.5">Staff have been called — someone is on the way to your table.</p>
                  ) : staffState?.error ? (
                    <p className="text-sm text-red-700 mt-1.5">{staffState.error}</p>
                  ) : (
                    <>
                      <p className="text-sm text-stone-600 mt-1.5">A staff member will come to your table.</p>
                      <button type="button" onClick={() => void callStaff()} className="mt-2.5 min-h-11 px-4 rounded-full text-sm font-semibold text-white active:brightness-90" style={{ background: brand }}>Call staff to my table</button>
                    </>
                  )
                ) : staffState?.phone ? (
                  <p className="text-sm text-stone-600 mt-1.5">
                    Call the restaurant:{" "}
                    <a href={`tel:${staffState.phone.replace(/[^+\d]/g, "")}`} className="inline-flex items-center gap-1 font-semibold text-stone-900 underline underline-offset-2 min-h-11">
                      <Phone size={14} /> {staffState.phone}
                    </a>
                  </p>
                ) : staffState?.address ? (
                  <p className="text-sm text-stone-600 mt-1.5">The restaurant hasn&rsquo;t listed a phone number — staff at {staffState.address} can help in person.</p>
                ) : staffState?.error ? (
                  <p className="text-sm text-red-700 mt-1.5">{staffState.error}</p>
                ) : (
                  <p className="text-sm text-stone-500 mt-1.5">Getting the restaurant&rsquo;s details…</p>
                )}
              </div>
            </div>
          )}
          {/* Composer = the sheet's footer: flush to the bottom edge,
              full-bleed, hairline divider above, sheet-matching
              background, safe-area padding below — no floating row,
              no dead space under it. While a reply is generating the
              send button becomes Stop (aborts client + server). */}
          <div className="shrink-0 flex gap-2 px-2.5 pt-2.5 border-t border-stone-200 bg-white" style={{ paddingBottom: "calc(0.625rem + env(safe-area-inset-bottom))" }}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") send(); }}
              placeholder="Ask about the menu…"
              aria-label="Ask about the menu"
              className="flex-1 min-h-11 rounded-full border border-stone-300 px-4 text-base outline-none transition focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10"
            />
            {busy ? (
              <button onClick={() => haltExchange("user")} className="min-h-11 min-w-11 rounded-full text-white flex items-center justify-center active:brightness-90" style={{ background: brand }} aria-label="Stop generating">
                <Square size={15} fill="currentColor" />
              </button>
            ) : (
              <button onClick={send} disabled={!input.trim()} className="min-h-11 min-w-11 rounded-full text-white flex items-center justify-center disabled:opacity-40 active:brightness-90" style={{ background: brand }} aria-label="Send question">
                <Send size={17} />
              </button>
            )}
          </div>
          </>
          )}
        </DrawerContent>
      </Drawer>
    </>
  );
}
