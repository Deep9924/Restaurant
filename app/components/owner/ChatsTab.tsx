"use client";
import { useEffect, useState } from "react";
import { ChevronLeft, Star } from "lucide-react";
import { cardCls } from "@/components/shared/primitives";
import type { OwnerActFn } from "@/components/owner/types";

// Assistant chat transcripts (scope §25 addendum): every guest chat
// with the menu assistant is kept server-side for 90 days so the
// owner can spot abuse (limit-hammering, floods) and read answer
// quality. The end-of-chat rating/suggestion shows on each row.
interface Summary {
  id: number; context: string; tableLabel: string | null;
  startedAt: number; updatedAt: number; endedAt: number | null; endReason: string | null;
  rating: number | null; feedback: string | null; messageCount: number; preview: string;
}
interface Full extends Summary {
  messages: { role: "user" | "assistant"; text: string; at: number }[];
  messagesJson: string;
}

const fmt = (ms: number) => new Date(ms).toLocaleString("en-CA", { dateStyle: "medium", timeStyle: "short" });
const END_LABEL: Record<string, string> = { manual: "Ended by guest", auto: "Auto-ended (idle)", limit: "Hit the limit", staff: "Escalated to staff" };

export function ChatsTab({ act }: { act: OwnerActFn }) {
  const [rows, setRows] = useState<Summary[] | null>(null);
  const [open, setOpen] = useState<Full | null>(null);

  useEffect(() => {
    let live = true;
    void (async () => {
      const data = (await act({ action: "chatTranscripts" })) as { transcripts?: Summary[] } | undefined;
      if (live && data?.transcripts) setRows(data.transcripts);
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openRow = async (id: number) => {
    const data = (await act({ action: "chatTranscript", id })) as { transcript?: Full } | undefined;
    if (data?.transcript) setOpen(data.transcript);
  };

  const list = rows === null ? (
    <p className="text-sm text-stone-400">Loading…</p>
  ) : rows.length === 0 ? (
    <p className="text-sm text-stone-400">No chats yet.</p>
  ) : (
    <div className="grid gap-2">
      {rows.map((t) => (
        <button key={t.id} type="button" onClick={() => void openRow(t.id)}
          aria-current={open?.id === t.id ? "true" : undefined}
          className={`${cardCls} text-left w-full p-3.5 active:bg-stone-50 ${open?.id === t.id ? "ring-2 ring-stone-900/70" : ""}`}>
          <span className="flex items-baseline gap-2 min-w-0">
            <span className="font-medium text-sm shrink-0">{t.context === "dinein" ? `Table ${t.tableLabel ?? ""}` : "Website"}</span>
            <span className="text-sm text-stone-600 truncate">{t.preview || "(no messages)"}</span>
            {t.rating ? <span className="ml-auto shrink-0 inline-flex items-center gap-1 text-sm"><Star size={13} className="fill-amber-400 text-amber-400" />{t.rating}</span> : null}
          </span>
          <span className="block text-xs text-stone-400 mt-1">
            {fmt(t.startedAt)} · {t.messageCount} message{t.messageCount === 1 ? "" : "s"} · {t.endReason ? (END_LABEL[t.endReason] ?? t.endReason) : "Still open"}
            {t.feedback ? ` · “${t.feedback.slice(0, 60)}”` : ""}
          </span>
        </button>
      ))}
    </div>
  );

  // Desktop is master-detail: the list stays put and the transcript
  // opens beside it. On a phone it's one column — list, then the
  // transcript replaces it with a back link, as before.
  return (
    <section aria-label="Assistant chats">
      <p className="text-sm text-stone-500 mb-3">Chats with the menu assistant, kept for 90 days. Useful for spotting guests who hammer the chat limit and for checking the assistant&rsquo;s answers.</p>
      <div className="grid gap-4 lg:grid-cols-[380px_minmax(0,1fr)] items-start">
        <div className={open ? "hidden lg:block min-w-0" : "min-w-0"}>{list}</div>
        <div className={open ? "min-w-0" : "hidden lg:block min-w-0"}>
          {open ? (
            <>
              <button type="button" onClick={() => setOpen(null)} className="lg:hidden inline-flex items-center gap-1 min-h-11 text-sm font-medium text-stone-600 active:text-stone-900">
                <ChevronLeft size={16} /> All chats
              </button>
              <div className={`${cardCls} mt-1 lg:mt-0 p-4 lg:p-6`}>
                <p className="text-sm text-stone-500">
                  {open.context === "dinein" ? `Table ${open.tableLabel ?? ""}` : "Website"} · {fmt(open.startedAt)}
                  {open.endReason ? ` · ${END_LABEL[open.endReason] ?? open.endReason}` : " · Still open"}
                  {open.rating ? <> · <Star size={13} className="inline -mt-0.5 fill-amber-400 text-amber-400" /> {open.rating}/5</> : ""}
                </p>
                {open.feedback && <p className="text-sm mt-1.5"><span className="text-stone-500">Suggestion:</span> “{open.feedback}”</p>}
                <div className="mt-4 space-y-2.5 max-w-3xl">
                  {open.messages.map((m, i) => (
                    <div key={i} className={m.role === "user" ? "flex justify-end" : ""}>
                      <div className={m.role === "user" ? "max-w-[85%] rounded-2xl rounded-br-md bg-stone-900 text-white px-3 py-1.5" : "max-w-[95%] px-0.5"}>
                        <p className="text-sm leading-relaxed whitespace-pre-wrap">{m.text}</p>
                        <p className="text-[11px] mt-0.5 text-stone-400">{m.role === "user" ? "Guest" : "Assistant"} · {new Date(m.at).toLocaleTimeString("en-CA", { timeStyle: "short" })}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </>
          ) : (
            <div className={`${cardCls} p-6 text-sm text-stone-400`}>Select a chat to read the transcript.</div>
          )}
        </div>
      </div>
    </section>
  );
}
