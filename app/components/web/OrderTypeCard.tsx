"use client";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import type { WebFeeQuote } from "@/lib/client/types";

export type WebOrderMode = "pickup" | "delivery";

/* The order-type choice lives at the TOP of the website ordering page,
   directly under the hero — and it is ONLY the choice: a segmented
   Delivery | Pickup control plus one small note line per type. The
   delivery address is NOT collected here (it used to block browsing
   before the guest had even seen the menu); it is asked in the
   review/checkout sheet, where the fee is confirmed with it. Pickup
   never needs an address anywhere. */
export function OrderTypeCard({ mode, onMode, fee, feeCents, hasAddress }: {
  mode: WebOrderMode;
  onMode: (m: WebOrderMode) => void;
  /** Latest fee quote — only known once an address exists (a returning
      guest's saved one); otherwise the note says the fee is confirmed
      at checkout. */
  fee: WebFeeQuote | null;
  feeCents: number;
  hasAddress: boolean;
}) {
  return (
    <section className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.10)] p-4 lg:flex lg:items-center lg:gap-6`} aria-label="Delivery or pickup">
      <div className="flex bg-stone-200/60 rounded-xl p-1 lg:w-[420px] lg:shrink-0" role="tablist" aria-label="Order type">
        {(["delivery", "pickup"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => onMode(m)}
            className={`flex-1 min-h-11 rounded-lg text-[15px] transition duration-150 active:scale-[0.98] ${mode === m ? "bg-white shadow-sm font-semibold text-stone-900" : "text-stone-600 font-medium"}`}>
            {m === "delivery" ? "Delivery" : "Pickup"}
          </button>
        ))}
      </div>

      {mode === "delivery" ? (
        <p className="text-sm text-stone-600 mt-3 lg:mt-0 leading-relaxed">
          {fee?.available && hasAddress ? (
            <>Delivery fee <span className="font-semibold text-stone-900">{feeCents === 0 ? "Free" : money(feeCents)}</span>
              {fee.etaMin ? <> · about {fee.etaMin} min</> : null}
              {fee.distanceKm > 0 ? <> · {fee.distanceKm} km away</> : null}
              . We arrange the courier for you.</>
          ) : (
            <>Add your address at checkout — we&rsquo;ll confirm the delivery fee and time there. We arrange the courier for you.</>
          )}
        </p>
      ) : (
        <p className="text-sm text-stone-600 mt-3 lg:mt-0 leading-relaxed">
          Pickup — pay online and we&rsquo;ll call your name when it&rsquo;s ready.
        </p>
      )}
    </section>
  );
}
