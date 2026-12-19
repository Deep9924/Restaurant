"use client";
import { useState } from "react";
import { Check } from "lucide-react";
import { money } from "@/components/shared/format";
import { btnOutline, cardCls, inputCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import type { GuestState } from "@/lib/client/types";

export type GuestPostFn = (b: Record<string, unknown>) => Promise<{ ok: boolean; data: Record<string, unknown> }>;

export function BillPanel({ state, post, onPaid, reload }: { state: GuestState; post: GuestPostFn; onPaid: () => void; reload: () => void }) {
  const bill = state.bill!;
  const [tip, setTip] = useState(15);
  const [msg, setMsg] = useState("");
  const [email, setEmail] = useState("");
  const [mode, setMode] = useState<"full" | "split">("full");
  const tipCents = Math.round((bill.subtotalCents * tip) / 100);
  const pay = async (extra: Record<string, unknown>) => {
    setMsg("");
    const { ok, data } = await post({ action: "pay", idempotencyKey: `pay-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, receiptEmail: email || undefined, ...extra });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Payment did not go through"); reload(); return; }
    const p = (data as { payment?: { status: string }; note?: string });
    if (p.payment?.status === "failed") { setMsg("Card declined (simulated). Try the other test card or pay cash."); return; }
    if (p.payment?.status === "pending_cash") { setMsg(p.note ?? "Show staff — they will confirm your cash."); reload(); return; }
    notifySuccess("Payment received.", "payment-received"); reload(); onPaid();
  };
  const makeShares = async () => {
    const { ok, data } = await post({ action: "makeShares", tipPercent: tip });
    if (!ok) setMsg((data as { error?: string }).error ?? "Could not split");
    reload();
  };
  return (
    <section className="px-4 lg:px-6 mt-5 lg:max-w-2xl lg:mx-auto w-full">
      <div className={`${cardCls} p-5`}>
        <div className="flex items-baseline justify-between mb-3">
          <h2 className="font-display text-[22px]">Bill</h2>
          <span className="text-sm text-stone-500">{state.tableLabel}</span>
        </div>
        <div className="text-[15px] grid gap-1.5">
          {Object.entries(bill.perGuest).map(([gname, g]) => (
            <div key={gname} className="flex justify-between"><span>{gname}</span><span className="tabular-nums">{money(g.subtotalCents + g.taxCents)}</span></div>
          ))}
          <div className="border-t border-stone-100 mt-1.5 pt-2 flex justify-between"><span>Subtotal</span><span className="tabular-nums">{money(bill.subtotalCents)}</span></div>
          <div className="flex justify-between text-stone-500"><span>Tax (GST + PST)</span><span className="tabular-nums">{money(bill.taxCents)}</span></div>
          {bill.paidCents > 0 && <div className="flex justify-between text-emerald-700"><span>Paid so far</span><span className="tabular-nums">−{money(bill.paidCents)}</span></div>}
          <div className="flex justify-between items-baseline border-t border-stone-100 mt-1.5 pt-2.5"><span className="font-semibold">Due</span><span className="font-semibold text-xl tabular-nums">{money(bill.dueCents)}</span></div>
        </div>
        {bill.dueCents > 0 && (
          <>
            <div className="mt-5">
              <div className="flex items-baseline justify-between mb-2">
                <span className="text-sm font-medium">Tip <span className="font-normal text-stone-400">(on the pre-tax subtotal)</span></span>
                <span className="text-sm font-semibold tabular-nums">{money(tipCents)}</span>
              </div>
              <div className="flex gap-2">
                {state.restaurant.tipPresets.map((p) => (
                  <button key={p} onClick={() => setTip(p)} aria-pressed={tip === p} className={`flex-1 min-h-11 rounded-xl border text-sm font-medium transition duration-150 active:scale-[0.97] ${tip === p ? "bg-stone-900 text-white border-stone-900" : "border-stone-300 bg-white"}`}>{p}%</button>
                ))}
              </div>
            </div>
            <input type="email" inputMode="email" autoComplete="email" aria-label="Email for receipt (optional)" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email for receipt (optional)" className={`${inputCls} mt-4`} />
            <div className="flex bg-stone-200/60 rounded-xl p-1 mt-4">
              <button onClick={() => setMode("full")} className={`flex-1 min-h-11 rounded-lg text-sm transition duration-150 ${mode === "full" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Pay in full</button>
              {state.splitAllowed && <button onClick={() => setMode("split")} className={`flex-1 min-h-11 rounded-lg text-sm transition duration-150 ${mode === "split" ? "bg-white shadow-sm font-semibold" : "text-stone-600 font-medium"}`}>Split the bill</button>}
            </div>
            {mode === "full" && (
              <div className="grid gap-2 mt-4">
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "ok" })} className="btn-brand w-full min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98]" style={{ background: state.restaurant.primaryColor }}>
                  Pay {money(bill.dueCents + tipCents)} by card (simulated)
                </button>
                <button onClick={() => pay({ tipPercent: tip, method: "cash" })} className={`${btnOutline} w-full`}>Pay cash at the counter</button>
                <button onClick={() => pay({ tipPercent: tip, method: "card", cardToken: "decline" })} className="text-xs text-stone-400 underline underline-offset-2 py-1 justify-self-center">Demo: simulate a declined card</button>
              </div>
            )}
            {mode === "split" && (
              <div className="mt-4 grid gap-2">
                {bill.shares.length === 0 && <button onClick={makeShares} className={`${btnOutline} w-full`}>Create shares for {Object.keys(bill.perGuest).length || 1} people</button>}
                {bill.shares.map((s) => (
                  <div key={s.id} className="flex items-center justify-between gap-2 border border-stone-200 rounded-xl px-3.5 py-3 text-sm">
                    <span className="min-w-0"><span className="font-medium">{s.label}</span><span className="text-stone-500 tabular-nums"> · {money(s.amountCents)}</span></span>
                    {s.status === "open" && <button onClick={() => pay({ shareId: s.id, method: "card", cardToken: "ok" })} className="btn-brand min-h-11 px-4 rounded-lg text-white text-sm font-medium shrink-0 transition duration-150 active:scale-[0.97]" style={{ background: state.restaurant.primaryColor }}>Pay share</button>}
                    {s.status === "paid" && <span className="inline-flex items-center gap-1 text-emerald-700 font-medium bg-emerald-50 px-2.5 py-1 rounded-full text-xs shrink-0"><Check className="w-3.5 h-3.5" />Paid</span>}
                    {s.status === "written_off" && <span className="text-stone-500 bg-stone-100 px-2.5 py-1 rounded-full text-xs shrink-0">Written off</span>}
                  </div>
                ))}
                {bill.shares.some((s) => s.status === "open") && <p className="text-xs text-stone-500 leading-relaxed">If a share cannot be paid, staff can help: another guest can cover it, shares can be settled in cash at the counter, or a manager can write it off. The table cannot close while a balance is open.</p>}
              </div>
            )}
          </>
        )}
        {bill.dueCents <= 0 && (
          <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5 mt-3 flex items-center gap-2"><Check className="w-4 h-4" />This bill is fully paid. Thank you.</p>
        )}
        {msg && <p className="text-sm mt-3 text-stone-700 bg-stone-50 border border-stone-200 rounded-xl px-3.5 py-2.5">{msg}</p>}
        <p className="text-xs text-stone-400 mt-3">Card payments are simulated in this phase — no real card is charged.</p>
      </div>
    </section>
  );
}
