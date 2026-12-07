"use client";
import { Star } from "lucide-react";
import { btnDark, cardCls } from "@/components/shared/primitives";
import { money } from "@/components/shared/format";
import { notifySuccess } from "@/components/shared/notify";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

const fmtDay = (ms: number) => new Date(ms).toLocaleDateString("en-CA", { month: "short", day: "numeric", year: "numeric" });

/** Featured promotion purchase (scope §20): the LocalEvents pattern —
    a paid boost with a time window and a Featured tag, first in the
    marketplace plus the Featured rail. Payment is simulated in this
    phase and labelled as such. */
export function PromoteTab({ state, act, ask }: { state: OwnerState; act: OwnerActFn; ask: (c: { title: string; description?: string; label: string; body: Record<string, unknown> }) => void }) {
  const promo = state.promotion;
  const listed = state.restaurant.listed === 1;
  return (
    <div className="grid gap-4 max-w-3xl text-sm">
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-2 flex items-center gap-2">
          <Star className="w-5 h-5 text-amber-500" fill="currentColor" /> Featured on the marketplace
        </h2>
        <p className="text-stone-600 leading-relaxed">
          A Featured placement puts your restaurant first in marketplace search and in the Featured rail,
          with a Featured tag on your card, for the whole window you buy. Buying while one is live extends it —
          the new window starts when the current one ends.
        </p>
        {promo.active ? (
          <div className="mt-4 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-wrap items-center gap-x-3 gap-y-1">
            <span className="font-semibold text-amber-900">Featured now</span>
            <span className="text-amber-800">{fmtDay(promo.active.startsAt)} → {fmtDay(promo.active.endsAt)}</span>
            <button className="ml-auto text-sm underline underline-offset-2 text-amber-900"
              onClick={() => ask({ title: "Cancel this Featured placement?", description: "Your card drops out of the Featured spots right away. Simulated payments are not refunded in this phase.", label: "Cancel placement", body: { action: "cancelPromotion", id: promo.active!.id } })}>
              Cancel
            </button>
          </div>
        ) : (
          <p className="mt-3 text-stone-500">You are not Featured right now.</p>
        )}
        {!listed && (
          <p className="mt-3 text-red-700 bg-red-50 border border-red-200 rounded-xl px-3.5 py-2.5">
            Your marketplace listing is off — turn it on in Settings → Marketplace listing before buying a placement.
          </p>
        )}
        <div className="grid sm:grid-cols-2 gap-3 mt-4">
          {promo.plans.map((p) => (
            <div key={p.days} className="border border-stone-200 rounded-2xl p-4 grid gap-2">
              <div className="flex items-baseline justify-between">
                <span className="font-display text-base">{p.days} days</span>
                <span className="font-semibold text-lg">{money(p.amountCents)}</span>
              </div>
              <p className="text-xs text-stone-400">Featured tag, first in search, Featured rail. No tax on the boost.</p>
              <button disabled={!listed}
                onClick={async () => {
                  const d = await act({ action: "buyPromotion", days: p.days, cardToken: "ok" });
                  if ((d as { promotion?: unknown })?.promotion) notifySuccess(`Featured for ${p.days} days.`, "promo-bought");
                }}
                className={`${btnDark} min-h-11 px-4 justify-center disabled:opacity-50`}>
                Buy {p.days}-day Featured
              </button>
              <button disabled={!listed} onClick={() => act({ action: "buyPromotion", days: p.days, cardToken: "decline" })}
                className="text-xs text-stone-400 underline underline-offset-2 justify-self-center disabled:opacity-50">
                Simulate a declined card
              </button>
            </div>
          ))}
        </div>
        <p className="text-xs text-stone-400 mt-3">Payment is simulated in this phase — no real card is charged. The placement itself is real: it goes live on the marketplace immediately.</p>
      </section>
    </div>
  );
}
