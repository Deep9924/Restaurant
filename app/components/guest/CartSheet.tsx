"use client";
import { useEffect, useRef } from "react";
import { X } from "lucide-react";
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerTitle } from "@/components/ui/drawer";
import { money } from "@/components/shared/format";
import { inputCls, labelCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import type { GuestCartLine } from "@/lib/client/types";

/* The one review step between the menu and the kitchen: every line can be
   adjusted (stepper, minus at 1 removes) or re-opened to fix its options,
   the guest's name is asked here — once, remembered — and Send lives here.
   Swipe down to dismiss (vaul drawer), like the item sheet. */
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
    <Drawer open onOpenChange={(o) => { if (!o) onClose(); }}>
      <DrawerContent className="mx-auto max-h-[92dvh] w-full max-w-md overflow-hidden rounded-t-3xl">
        <DrawerTitle className="sr-only">Review your order</DrawerTitle>
        <DrawerDescription className="sr-only">Check your items, then send the order to the kitchen.</DrawerDescription>
        <div className="shrink-0 flex items-start justify-between px-5 pt-5 pb-1">
          <h3 className="font-display text-[24px] leading-tight">Your order</h3>
          <DrawerClose asChild>
            <button aria-label="Close" className="flex h-11 w-11 -mr-2 -mt-1.5 items-center justify-center rounded-full bg-stone-100 text-stone-600 transition duration-150 active:scale-95">
              <X className="h-5 w-5" />
            </button>
          </DrawerClose>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-5 pb-5">
          <div className="grid gap-1 mt-1">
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
            <input data-vaul-no-drag id="cart-name" ref={nameRef} value={name} onChange={(e) => onName(e.target.value)} placeholder="e.g. Alex"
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
      </DrawerContent>
    </Drawer>
  );
}
