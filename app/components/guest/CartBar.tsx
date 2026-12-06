"use client";
import { X } from "lucide-react";
import { money } from "@/components/shared/format";
import type { GuestCartLine } from "@/lib/client/types";

export function CartBar({ cart, cartCount, cartTotal, sessionOpen, brand, onRemove, onSubmit }: {
  cart: GuestCartLine[]; cartCount: number; cartTotal: number; sessionOpen: boolean; brand: string;
  onRemove: (key: string) => void; onSubmit: () => void;
}) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 animate-rise">
      <div className="max-w-md mx-auto px-3" style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <div className="bg-stone-900 text-white rounded-2xl p-4 shadow-[0_-4px_24px_rgba(28,25,23,0.25)]">
          <div className="flex items-baseline justify-between mb-1">
            <span className="font-semibold">Your order</span>
            <span className="text-sm text-stone-400">{cartCount} item{cartCount === 1 ? "" : "s"}</span>
          </div>
          <div className="max-h-36 overflow-y-auto">
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-2 py-1.5 text-sm">
                <span className="flex-1 min-w-0 truncate">{l.qty} × {l.name}{l.modifierNames.length ? <span className="text-stone-400"> ({l.modifierNames.join(", ")})</span> : ""}</span>
                <span className="tabular-nums">{money(l.unitCents * l.qty)}</span>
                <button className="w-8 h-8 -mr-1 flex items-center justify-center text-stone-400 transition active:scale-90" onClick={() => onRemove(l.key)} aria-label={`Remove ${l.name}`}><X className="w-4 h-4" /></button>
              </div>
            ))}
          </div>
          <div className="flex justify-between border-t border-white/15 mt-1.5 pt-2.5 text-sm">
            <span className="text-stone-300">Total</span><span className="font-semibold tabular-nums">{money(cartTotal)}</span>
          </div>
          <button disabled={!sessionOpen} onClick={onSubmit} className="btn-brand w-full min-h-12 mt-3 rounded-xl font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100" style={{ background: brand }}>
            Send order · {money(cartTotal)}
          </button>
          {!sessionOpen && <p className="text-xs text-stone-400 text-center mt-2">Ordering opens when staff start your table.</p>}
        </div>
      </div>
    </div>
  );
}
