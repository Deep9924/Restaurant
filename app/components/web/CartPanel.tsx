"use client";
import { useEffect, type ReactNode } from "react";
import { money } from "@/components/shared/format";
import { cardCls, inputCls, labelCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import type { GuestCartLine } from "@/lib/client/types";

/* The wide-screen counterpart of the review sheet (standard ordering-
   site practice): at lg widths the menu stays a readable column and
   the order lives in a sticky panel beside it — same lines, same name
   field, same itemised totals, same sticky Pay action, no bottom bar
   needed. Below lg the guest-pattern CartBar + review sheet take over;
   this panel is never rendered there. */
export function CartPanel({ cart, cartTotal, name, nameError, brand, summary, totals, submitLabel, submitDisabled, footerNote, checkoutMode = false, onName, onQty, onEdit, onSubmit }: {
  cart: GuestCartLine[];
  cartTotal: number;
  name: string;
  nameError: boolean;
  brand: string;
  /** Website stepped checkout (scope §27): the panel is just the cart
      + a "Go to checkout" button — name, address, promo and payment
      all live in the checkout steps, not in the panel. */
  checkoutMode?: boolean;
  /** Order-type block (chosen type + address) shown above the lines. */
  summary?: ReactNode;
  /** Itemised totals block (subtotal / tax / delivery / total). */
  totals?: ReactNode;
  submitLabel: string;
  submitDisabled?: boolean;
  footerNote?: ReactNode;
  onName: (v: string) => void;
  onQty: (key: string, qty: number) => void;
  onEdit: (line: GuestCartLine) => void;
  onSubmit: () => void;
}) {
  useEffect(() => {
    if (nameError) document.getElementById("panel-name")?.focus();
  }, [nameError]);

  return (
    <section aria-label="Your order" className={`${cardCls} p-5`}>
      <h2 className="font-display text-lg leading-tight mb-3">Your order</h2>
      {cart.length === 0 ? (
        <p className="text-[15px] text-stone-500 leading-relaxed">
          Your cart is empty. Add something from the menu and it will show up here, ready to check out.
        </p>
      ) : (
        <>
          {!checkoutMode && summary}
          <div className="grid gap-1 mb-2">
            {cart.map((l) => (
              <div key={l.key} className="flex items-center gap-1.5 py-1.5 border-b border-stone-100 last:border-0 min-w-0">
                <button type="button" onClick={() => onEdit(l)} className="flex-1 min-w-0 overflow-hidden text-left rounded-lg px-1 -mx-1 py-1 transition duration-150 active:bg-stone-50" aria-label={`Edit ${l.name}`}>
                  <span className="block font-medium text-[15px] truncate">{l.name}</span>
                  {l.modifierNames.length > 0 && <span className="block text-[13px] text-stone-500 truncate">{l.modifierNames.join(", ")}</span>}
                  {l.instructions && <span className="block text-[13px] text-stone-500 truncate">&ldquo;{l.instructions}&rdquo;</span>}
                  <span className="block text-[13px] text-stone-500 tabular-nums">{money(l.unitCents)} each · tap to edit</span>
                </button>
                <QtyStepper small qty={l.qty} onQty={(q) => onQty(l.key, q)} />
                <span className="w-14 shrink-0 text-right font-semibold tabular-nums">{money(l.unitCents * l.qty)}</span>
              </div>
            ))}
          </div>

          {!checkoutMode && (
            <div className="mt-3">
              <label className={labelCls} htmlFor="panel-name">Your name <span className="font-normal text-stone-500">— the name we call when your order is ready</span></label>
              <input id="panel-name" data-vaul-no-drag value={name} onChange={(e) => onName(e.target.value)}
                className={`${inputCls} w-full ${nameError ? "!border-red-400" : ""}`} placeholder="e.g. Sam"
                autoComplete="name" aria-invalid={nameError || undefined} />
              {nameError && <p className="text-sm text-red-700 mt-1.5">Add your name so we can call it out when the order is ready.</p>}
            </div>
          )}

          <div className="mt-3.5">
            {totals ?? (
              <div className="flex justify-between text-[15px] mb-2.5">
                <span className="text-stone-500">Total</span>
                <span className="font-semibold tabular-nums">{money(cartTotal)}</span>
              </div>
            )}
            <button onClick={onSubmit} disabled={submitDisabled}
              className="btn-brand w-full min-h-12 rounded-xl text-white font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100" style={{ background: brand }}>
              {submitLabel}
            </button>
            {!checkoutMode && footerNote}
          </div>
        </>
      )}
    </section>
  );
}
