"use client";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Send, X } from "lucide-react";
import { money } from "@/components/shared/format";

// Guest "Ask <Restaurant>" chat (scope §25). Streams the server-side
// assistant's answer token by token. Dish cards in a reply are rendered
// from server data (name/price from the DB) and open the dish sheet —
// the chat itself never adds to a cart or orders.
interface Card { id: number; name: string; photoUrl: string; priceCents: number; regularPriceCents: number }
interface Msg { role: "user" | "assistant"; text: string; dishes?: Card[] }

const FALLBACK = "I can't answer right now — the menu search above can help, or ask our staff.";

export default function AssistantChat({ restaurantName, brand, scopeParam, onPick }: {
  restaurantName: string;
  brand: string;
  scopeParam: string; // "t=<table token>" or "s=<slug>" or "" (host tenant)
  onPick: (id: number) => void;
}) {
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const listRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [msgs, open]);

  // The server streams already-sanitized text; tokens render as-is.
  const display = (text: string) => text;

  async function send() {
    const text = input.trim();
    if (!text || busy) return;
    setInput("");
    const history: Msg[] = [...msgs, { role: "user", text }];
    setMsgs([...history, { role: "assistant", text: "" }]);
    setBusy(true);
    const setLast = (patch: Partial<Msg>) =>
      setMsgs((cur) => cur.map((m, i) => (i === cur.length - 1 ? { ...m, ...patch } : m)));
    try {
      const res = await fetch("/api/assistant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...Object.fromEntries(new URLSearchParams(scopeParam)), messages: history.map((m) => ({ role: m.role, text: m.text })) }),
      });
      if (!res.ok || !res.body) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        setLast({ text: res.status === 429 || res.status === 503 ? (j.error ?? FALLBACK) : FALLBACK });
        return;
      }
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buf = "";
      let acc = "";
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += decoder.decode(value, { stream: true });
        const lines = buf.split("\n");
        buf = lines.pop() ?? "";
        for (const line of lines) {
          if (!line.trim()) continue;
          const ev = JSON.parse(line) as { t: string; s?: string; reply?: string; dishes?: Card[]; error?: string };
          if (ev.t === "tok") { acc += ev.s ?? ""; setLast({ text: display(acc) }); }
          else if (ev.t === "done") { setLast({ text: ev.reply ?? acc, dishes: ev.dishes ?? [] }); }
          else if (ev.t === "err") { setLast({ text: ev.error ?? FALLBACK }); }
        }
      }
      setMsgs((cur) => cur.map((m, i) => (i === cur.length - 1 && !m.text ? { ...m, text: FALLBACK } : m)));
    } catch {
      setLast({ text: FALLBACK });
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {!open && (
        <button onClick={() => setOpen(true)} className="fixed right-4 bottom-24 lg:bottom-6 z-40 min-h-11 pl-3 pr-4 rounded-full text-white font-semibold text-sm shadow-lg flex items-center gap-2 active:brightness-90" style={{ background: brand }} aria-label={`Ask ${restaurantName}`}>
          <MessageCircle size={18} /> Ask {restaurantName}
        </button>
      )}
      {open && (
        <div className="fixed z-40 inset-x-3 bottom-24 sm:left-auto sm:right-4 sm:w-96 lg:bottom-6 bg-white rounded-2xl shadow-2xl border border-stone-200 flex flex-col overflow-hidden" style={{ maxHeight: "70vh" }} role="dialog" aria-label={`Ask ${restaurantName}`}>
          <div className="flex items-center gap-2 px-3.5 py-2.5 text-white" style={{ background: brand }}>
            <MessageCircle size={16} />
            <p className="font-semibold text-[13px] flex-1">Ask {restaurantName}</p>
            <button onClick={() => setOpen(false)} className="min-h-9 min-w-9 flex items-center justify-center rounded-full active:bg-white/20" aria-label="Close assistant"><X size={17} /></button>
          </div>
          <div ref={listRef} className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2 min-h-40">
            {msgs.length === 0 && (
              <p className="text-[13px] leading-normal text-stone-500">Ask about dishes, prices, today's specials, or allergens. Answers come from this restaurant's menu.</p>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 text-white px-3 py-1.5" : "max-w-[95%] px-0.5 py-0.5"}>
                  <p className="text-[15px] leading-[1.5] whitespace-pre-wrap">{m.text || (busy && i === msgs.length - 1 ? "…" : "")}</p>
                  {m.dishes && m.dishes.length > 0 && (
                    <div className="mt-2 space-y-1.5">
                      {m.dishes.map((d) => (
                        <button key={d.id} onClick={() => onPick(d.id)} className="w-full flex items-center gap-2.5 bg-white border border-stone-200 rounded-xl p-2 text-left active:bg-stone-50 min-h-11">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={d.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" loading="lazy" />
                          <span className="flex-1 min-w-0">
                            <span className="block text-sm font-medium truncate">{d.name}</span>
                            <span className="block text-[13px]">
                              {d.regularPriceCents > d.priceCents && <span className="text-stone-400 line-through mr-1.5">{money(d.regularPriceCents)}</span>}
                              <span className={d.regularPriceCents > d.priceCents ? "text-red-700 font-semibold" : "text-stone-600"}>{money(d.priceCents)}</span>
                            </span>
                          </span>
                          <span className="text-xs font-semibold shrink-0" style={{ color: brand }}>View</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
          <div className="flex gap-2 p-2.5 border-t border-stone-100">
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void send(); }}
              placeholder="Ask about the menu…"
              aria-label="Ask about the menu"
              className="flex-1 min-h-11 rounded-full border border-stone-300 px-4 text-base outline-none focus:border-stone-500"
            />
            <button onClick={() => void send()} disabled={busy || !input.trim()} className="min-h-11 min-w-11 rounded-full text-white flex items-center justify-center disabled:opacity-40 active:brightness-90" style={{ background: brand }} aria-label="Send question">
              <Send size={17} />
            </button>
          </div>
        </div>
      )}
    </>
  );
}
