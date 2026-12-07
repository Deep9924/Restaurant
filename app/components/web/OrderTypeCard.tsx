"use client";
import { money } from "@/components/shared/format";
import { cardCls, labelCls } from "@/components/shared/primitives";
import { AddressAutocomplete, type PickedAddress } from "@/components/shared/AddressAutocomplete";
import type { WebFeeQuote } from "@/lib/client/types";

export type WebOrderMode = "pickup" | "delivery";

/* The order-type choice lives at the TOP of the website ordering page,
   directly under the hero, in a prominent card with the same segmented
   treatment as the guest screen's main controls — not in a form at the
   bottom of the page. Delivery expands its address block right here in
   the card; pickup shows the pickup details in the same place. */
export function OrderTypeCard({ mode, onMode, address, onAddressChange, onPickAddress, geo, localityHint, restaurantAddress, fee, feeCents }: {
  mode: WebOrderMode;
  onMode: (m: WebOrderMode) => void;
  address: string;
  onAddressChange: (v: string) => void;
  onPickAddress: (p: PickedAddress) => void;
  geo: { lat: number; lng: number } | null;
  localityHint?: string;
  restaurantAddress: string;
  fee: WebFeeQuote | null;
  feeCents: number;
}) {
  const blocked = mode === "delivery" && fee !== null && !fee.available;
  return (
    <section className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.10)] p-4`} aria-label="Delivery or pickup">
      <div className="flex bg-stone-200/60 rounded-xl p-1" role="tablist" aria-label="Order type">
        {(["delivery", "pickup"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} onClick={() => onMode(m)}
            className={`flex-1 min-h-11 rounded-lg text-[15px] transition duration-150 active:scale-[0.98] ${mode === m ? "bg-white shadow-sm font-semibold text-stone-900" : "text-stone-600 font-medium"}`}>
            {m === "delivery" ? "Delivery" : "Pickup"}
          </button>
        ))}
      </div>

      {mode === "delivery" ? (
        <div className="mt-4">
          <label className={labelCls} htmlFor="delivery-address">Delivery address</label>
          <AddressAutocomplete
            value={address}
            onChange={onAddressChange}
            onPick={onPickAddress}
            biasLat={geo?.lat} biasLng={geo?.lng}
            localityHint={localityHint}
            placeholder="Delivery address — start typing"
          />
          {blocked && (
            <p className="text-sm text-red-700 mt-2.5">Delivery isn&rsquo;t available to that address right now — pickup is still available.</p>
          )}
          {fee?.available && (
            <p className="text-sm text-stone-600 mt-2.5">
              Delivery fee <span className="font-semibold text-stone-900">{feeCents === 0 ? "Free" : money(feeCents)}</span>
              {fee.etaMin ? <> · about {fee.etaMin} min</> : null}
              {fee.distanceKm > 0 ? <> · {fee.distanceKm} km away</> : null}
              . We arrange the courier for you.
            </p>
          )}
          {!fee && address.trim().length >= 4 && (
            <p className="text-sm text-stone-500 mt-2.5">Checking delivery to that address…</p>
          )}
        </div>
      ) : (
        <div className="mt-4 text-[15px] leading-relaxed">
          <p><span className="font-semibold">Pickup from</span> {restaurantAddress}</p>
          <p className="text-sm text-stone-500 mt-1">
            Your food goes to the kitchen as soon as your payment goes through — this page keeps you posted until it&rsquo;s ready.
          </p>
        </div>
      )}
    </section>
  );
}
