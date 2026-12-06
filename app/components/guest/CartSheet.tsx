"use client";
import { useEffect, useRef } from "react";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { money } from "@/components/shared/format";
import { inputCls, labelCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import type { GuestCartLine } from "@/lib/client/types";

/* The one review step between the menu and the kitchen: every line can be
   adjusted (stepper, minus at 1 removes) or re-opened to fix its options,
   the guest's name is asked here — once, remembered — and Send lives here. */
export function CartSheet({ cart, cartTotal, name, nameError, brand, onName, onQty, onEdit, onSubmit, onClose }: {
  cart: GuestCartLine[]; cartTotal: number;
  name: string; nameError: boolean; brand: string;
  onName: (v: string) => void;
  onQty: (key: string, qty: number) => void;
  onEdit: (line: GuestCartLine) => void;
  onSubmit: () => void;
  onClose: () => void;
}) {
  const nameRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (nameError) nameRef.current?.focus(); }, [nameError]);
  return (
    <Sheet open onOpenChange={(o) => { if (!o) onClose(); }}>
      <SheetContent side="bottom" className="mx-auto max-h-[90dvh] w-full max-w-md gap-0 overflow-hidden rounded-t-3xl p-0">
        <SheetTitle className="sr-only">Review your order</SheetTitle>
        <SheetDescription className="sr-only">Check your items, then send the order to the kitchen.</SheetDescription>
        <div className="flex-1 min-h-0 overflow-y-auto p-5">
          <h3 className="font-display text-[24px] leading-tight">Your order</h3>
          <div className="grid gap-1 mt-3">
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-2.5 py-2 border-b border-stone-100 last:border-0">
                <button type="button" onClick={() => onEdit(l)} className="flex-1 min-w-0 text-left py-1" aria-label={`Edit ${l.name}`}>
                  <span className="block font-medium text-[15px] leading-snug truncate">{l.name}</span>
                  {l.modifierNames.length > 0 && <span className="block text-[13px] text-stone-500 truncate">{l.modifierNames.join(", ")}</span>}
                  {l.instructions && <span className="block text-[13px] text-stone-500 truncate">“{l.instructions}”</span>}
                  {l.allergenNote && <span className="block text-[13px] text-red-700 font-medium truncate">Allergy: {l.allergenNote}</span>}
                  <span className="block text-[13px] text-stone-400 tabular-nums">{money(l.unitCents)} each · tap to edit</span>
                </button>
                <QtyStepper small qty={l.qty} onQty={(q) => onQty(l.key, q)} />
                <span className="w-[70px] text-right font-semibold tabular-nums text-[15px]">{money(l.unitCents * l.qty)}</span>
              </div>
            ))}
          </div>
          <div className="mt-4">
            <label className={labelCls} htmlFor="cart-name">Your name <span className="font-normal text-stone-400">— so the table can see who ordered what</span></label>
            <input id="cart-name" ref={nameRef} value={name} onChange={(e) => onName(e.target.value)} placeholder="e.g. Alex"
              className={`${inputCls} ${nameError ? "!border-red-400" : ""}`} />
            {nameError && <p className="text-[13px] text-red-700 mt-1.5">Add your name so staff know whose food is whose.</p>}
          </div>
        </div>
        <div className="shrink-0 border-t border-stone-200 bg-white px-5 pt-3" style={{ paddingBottom: "max(1rem, env(safe-area-inset-bottom))" }}>
          <div className="flex justify-between text-[15px] mb-2.5"><span className="text-stone-500">Total <span className="text-stone-400">(tax added on the bill)</span></span><span className="font-semibold tabular-nums">{money(cartTotal)}</span></div>
          <button onClick={onSubmit} className="btn-brand w-full min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98]" style={{ background: brand }}>
            Send order · {money(cartTotal)}
          </button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
