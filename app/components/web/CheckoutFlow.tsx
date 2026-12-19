"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, Check, ChevronDown, ChevronRight, Plus, Tag, X } from "lucide-react";
import { money } from "@/components/shared/format";
import { inputCls, labelCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import { AddressAutocomplete, type PickedAddress } from "@/components/shared/AddressAutocomplete";
import type { GuestCartLine, MenuItem, WebFeeQuote } from "@/lib/client/types";
import type { WebOrderMode } from "@/components/web/OrderTypeCard";

/* The website checkout (scope §27): a stepped full-page flow in the
   clean food-ordering pattern (Square Online / DoorDash class) — no
   card-inside-card: sections sit on the page background, separated by
   hairlines and space. Slim top (back arrow + "Checkout" + a quiet
   step row), airy item rows, a collapsible promo row, a label/amount
   summary, and the step's primary action in a sticky bottom bar
   (phone) or a sticky summary panel (desktop ≥lg). Pay-first is
   unchanged: the order reaches the kitchen only once step 3's payment
   succeeds; a decline parks it in awaiting-payment for retry. */
export function CheckoutFlow(props: {
  brand: string;
  mode: WebOrderMode;
  restaurantName: string;
  restaurantAddress: string;
  cart: GuestCartLine[];
  cartCount: number;
  itemById: Map<number, MenuItem>;
  onQty: (key: string, qty: number) => void;
  onEdit: (line: GuestCartLine) => void;
  onExit: () => void;
  subtotal: number;
  discount: number;
  taxCents: number;
  deliveryFeeCents: number;
  fee: WebFeeQuote | null;
  deliveryBlocked: boolean;
  grandTotal: number;
  promoInput: string;
  onPromoInput: (v: string) => void;
  promoApplied: { code: string } | null;
  promoError: string;
  promoBusy: boolean;
  onApplyPromo: () => void;
  onRemovePromo: () => void;
  name: string;
  onName: (v: string) => void;
  nameError: boolean;
  onNameError: (v: boolean) => void;
  phone: string;
  onPhone: (v: string) => void;
  address: string;
  onTypeAddress: (v: string) => void;
  onPickAddress: (p: PickedAddress) => void;
  pickedAddr: PickedAddress | null;
  biasLat?: number;
  biasLng?: number;
  localityHint?: string;
  paying: boolean;
  onPay: (cardToken: string) => void;
  /** Sync the steps with the browser history (non-embed only): entering
      checkout pushes an entry per step, so the browser/Android back
      button walks back a step, then out to the restaurant menu — the
      cart intact — instead of leaving the restaurant for the page the
      guest came from (the marketplace). Off in the embed, whose
      history belongs to the host page. */
  historySync?: boolean;
  onStepChange?: (n: number) => void;
}) {
  const [step, setStep] = useState(1);
  const [promoOpen, setPromoOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const p = props;
  const exitRef = useRef(p.onExit); exitRef.current = p.onExit;
  const stepChangeRef = useRef(p.onStepChange); stepChangeRef.current = p.onStepChange;

  // Browser-back wiring: one history entry per step, tagged with the
  // step it represents. popstate is the single driver — a popped entry
  // naming a step goes to that step; a popped entry without one is the
  // menu underneath, so checkout exits. The in-app back arrow rides
  // the same path (history.back()) so the two never disagree.
  useEffect(() => {
    if (!p.historySync) return;
    window.history.pushState({ ttCheckout: 1 }, "");
    const onPop = (e: PopStateEvent) => {
      const s = (e.state as { ttCheckout?: number } | null)?.ttCheckout;
      if (typeof s === "number" && s >= 1 && s <= 3) { setStep(s); stepChangeRef.current?.(s); }
      else exitRef.current();
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // Mount-only: the entry is pushed once per checkout session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const goToStep = (n: number) => {
    if (p.historySync) window.history.pushState({ ttCheckout: n }, "");
    setStep(n);
    p.onStepChange?.(n);
  };
  const goBack = () => {
    if (p.historySync) { window.history.back(); return; }
    if (step === 1) p.onExit();
    else { setStep(step - 1); p.onStepChange?.(step - 1); }
  };
  const delivery = p.mode === "delivery";
  const feeKnown = !delivery || (p.fee !== null && p.fee.available);
  const detailsBlocked = !p.name.trim() || (delivery && (p.address.trim().length < 4 || !feeKnown));

  const steps = ["Review", "Details", "Payment"];
  const header = (
    <div className="pt-6">
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={goBack}
          className="min-h-11 min-w-11 -ml-2 flex items-center justify-center rounded-full text-stone-700 active:bg-stone-200/60" aria-label="Back">
          <ArrowLeft size={20} />
        </button>
        <h1 className="font-display text-[22px] leading-tight">Checkout</h1>
        <span className="ml-auto text-sm text-stone-500">{p.restaurantName}</span>
      </div>
      <div className="flex items-center gap-2 mt-3" role="list" aria-label="Checkout steps">
        {steps.map((label, i) => {
          const n = i + 1;
          const state = n < step ? "done" : n === step ? "current" : "todo";
          return (
            <div key={label} className="flex items-center gap-2" role="listitem" aria-current={state === "current" ? "step" : undefined}>
              {i > 0 && <span className="text-stone-300" aria-hidden>·</span>}
              <span className={`flex items-center gap-1.5 text-[13px] whitespace-nowrap ${state === "current" ? "font-semibold text-stone-900" : state === "done" ? "text-stone-600" : "text-stone-400"}`}>
                <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[11px] font-semibold shrink-0 ${state === "current" ? "text-white" : state === "done" ? "bg-emerald-100 text-emerald-800" : "bg-stone-200/70 text-stone-400"}`} style={state === "current" ? { background: p.brand } : undefined}>
                  {state === "done" ? <Check size={11} /> : n}
                </span>
                {label}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );

  const summaryRows = (
    <div className="grid gap-1.5 text-[15px]">
      <div className="flex justify-between"><span className="text-stone-500">Subtotal</span><span className="w-24 text-right tabular-nums">{money(p.subtotal)}</span></div>
      {p.discount > 0 && (
        <div className="flex justify-between"><span className="text-stone-500">Discount{p.promoApplied ? ` (${p.promoApplied.code})` : ""}</span><span className="w-24 text-right tabular-nums text-emerald-700">−{money(p.discount)}</span></div>
      )}
      {delivery && (feeKnown
        ? <div className="flex justify-between"><span className="text-stone-500">Delivery{p.fee?.etaMin ? ` · about ${p.fee.etaMin} min` : ""}</span><span className="w-24 text-right tabular-nums">{p.deliveryFeeCents === 0 ? "Free" : money(p.deliveryFeeCents)}</span></div>
        : <p className="text-sm text-stone-400">Delivery — calculated in Details</p>)}
      <div className="flex justify-between"><span className="text-stone-500">Tax</span><span className="w-24 text-right tabular-nums">{money(p.taxCents)}</span></div>
      <div className="flex justify-between border-t border-stone-200 pt-2 mt-1 font-semibold text-base"><span>Total</span><span className="w-24 text-right tabular-nums">{money(p.grandTotal)}</span></div>
    </div>
  );

  const primary: { label: string; onClick: () => void; disabled: boolean } =
    step === 1 ? { label: "Continue", onClick: () => goToStep(2), disabled: p.cart.length === 0 }
    : step === 2 ? { label: "Continue", onClick: () => { if (!p.name.trim()) { p.onNameError(true); return; } goToStep(3); }, disabled: detailsBlocked }
    : { label: p.paying ? "Paying…" : `Pay ${money(p.grandTotal)}`, onClick: () => p.onPay("ok"), disabled: p.paying };
  const primaryBtn = (extraCls = "") => (
    <button type="button" onClick={primary.onClick} disabled={primary.disabled}
      className={`btn-brand min-h-12 rounded-xl text-white font-semibold inline-flex items-center justify-center gap-1.5 px-6 transition active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100 ${extraCls}`} style={{ background: p.brand }}>
      {primary.label}{step < 3 && <ChevronRight size={17} />}
    </button>
  );

  return (
    <div className="max-w-3xl lg:max-w-[1200px] mx-auto w-full px-4 sm:px-5 lg:px-6 pb-32 lg:pb-16">
      {header}
      <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16 lg:items-start mt-2">
        <div className="min-w-0">
          {step === 1 && (
            <section aria-label="Review your order">
              <div className="divide-y divide-stone-200/80">
                {p.cart.map((l) => {
                  const item = p.itemById.get(l.itemId);
                  return (
                    <div key={l.key} className="flex gap-3 py-4 min-w-0">
                      {item?.photoUrl
                        ? <img src={item.photoUrl} alt="" className="w-14 h-14 rounded-xl object-cover shrink-0" loading="lazy" />
                        : <span className="w-14 h-14 rounded-xl bg-stone-200/60 shrink-0" aria-hidden />}
                      <div className="flex-1 min-w-0">
                        <button type="button" onClick={() => p.onEdit(l)} className="block w-full text-left rounded-lg transition active:bg-stone-200/40 min-h-11 py-1 -my-1" aria-label={`Edit ${l.name}`}>
                          <span className="flex items-baseline justify-between gap-3">
                            <span className="font-semibold text-[15px] truncate">{l.name}</span>
                            <span className="font-semibold tabular-nums whitespace-nowrap" data-line-total>{money(l.unitCents * l.qty)}</span>
                          </span>
                          {(l.modifierNames.length > 0 || l.instructions) && (
                            <span className="block text-[13px] text-stone-500 truncate mt-0.5">
                              {[...l.modifierNames, l.instructions ? `“${l.instructions}”` : ""].filter(Boolean).join(", ")}
                            </span>
                          )}
                        </button>
                        <div className="flex items-center gap-3 mt-2">
                          <QtyStepper compact qty={l.qty} onQty={(q) => p.onQty(l.key, q)} />
                          <span className="text-[13px] text-stone-500 tabular-nums">{money(l.unitCents)} each</span>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Promo: a quiet row that expands inline; the applied
                  state is a chip with a remove ×. */}
              <div className="border-t border-stone-200/80">
                {p.promoApplied ? (
                  <div className="flex items-center gap-2 py-3.5">
                    <Tag size={16} className="text-emerald-700 shrink-0" />
                    <span className="text-sm font-medium">{p.promoApplied.code} applied</span>
                    <span className="text-sm text-emerald-700">−{money(p.discount)}</span>
                    <button type="button" onClick={p.onRemovePromo} className="ml-auto min-h-11 min-w-11 flex items-center justify-center rounded-full text-stone-500 active:bg-stone-200/60" aria-label={`Remove code ${p.promoApplied.code}`}>
                      <X size={17} />
                    </button>
                  </div>
                ) : promoOpen ? (
                  <div className="py-3.5">
                    <div className="flex gap-2">
                      <input value={p.promoInput} onChange={(e) => p.onPromoInput(e.target.value)}
                        onKeyDown={(e) => { if (e.key === "Enter") p.onApplyPromo(); }}
                        placeholder="Promo code" aria-label="Promo code" autoCapitalize="characters" autoCorrect="off" autoFocus
                        className={`${inputCls} flex-1 min-w-0 font-mono uppercase`} />
                      <button type="button" onClick={p.onApplyPromo} disabled={p.promoBusy || !p.promoInput.trim()}
                        className="min-h-11 px-4 rounded-xl border border-stone-300 font-semibold text-sm bg-white active:bg-stone-100 disabled:opacity-50 shrink-0">
                        {p.promoBusy ? "Checking…" : "Apply"}
                      </button>
                      <button type="button" onClick={() => setPromoOpen(false)} className="min-h-11 min-w-11 flex items-center justify-center rounded-full text-stone-500 active:bg-stone-200/60" aria-label="Close promo code">
                        <X size={17} />
                      </button>
                    </div>
                    {p.promoError && <p className="text-sm text-red-700 mt-1.5">{p.promoError}</p>}
                  </div>
                ) : (
                  <button type="button" onClick={() => setPromoOpen(true)} className="w-full flex items-center gap-2 py-3.5 min-h-11 text-left text-[15px] font-medium text-stone-700 active:bg-stone-200/40 rounded-lg" aria-expanded={promoOpen}>
                    <Plus size={17} className="text-stone-400" /> Add a promo code
                    <ChevronRight size={16} className="ml-auto text-stone-400" />
                  </button>
                )}
              </div>

              {/* Summary under the items on phone; on desktop it lives
                  in the sticky side panel instead. */}
              <div className="border-t border-stone-200/80 pt-4 lg:hidden">{summaryRows}</div>
            </section>
          )}

          {step === 2 && (
            <section aria-label="Your details" className="pt-4">
              <div className="grid gap-4">
                <div>
                  <label className={labelCls} htmlFor="co-name">Your name</label>
                  <input id="co-name" value={p.name} onChange={(e) => { p.onName(e.target.value); if (e.target.value.trim()) p.onNameError(false); }}
                    className={`${inputCls} w-full ${p.nameError ? "!border-red-400" : ""}`} placeholder="e.g. Sam" autoComplete="name" aria-invalid={p.nameError || undefined} />
                  {p.nameError
                    ? <p className="text-sm text-red-700 mt-1.5">Add your name so we can call it out when the order is ready.</p>
                    : <p className="text-[13px] text-stone-500 mt-1.5">The name we call when your order is ready.</p>}
                </div>
                <div>
                  <label className={labelCls} htmlFor="co-phone">Phone</label>
                  <input id="co-phone" value={p.phone} onChange={(e) => p.onPhone(e.target.value)}
                    className={`${inputCls} w-full`} placeholder="e.g. 306 555 0123" autoComplete="tel" inputMode="tel" />
                  <p className="text-[13px] text-stone-500 mt-1.5">Only if we need to reach you about the order.</p>
                </div>
                {delivery ? (
                  <div className="rounded-xl bg-stone-200/40 px-3.5 py-3">
                    <div className={labelCls}>Delivery address</div>
                    <AddressAutocomplete
                      value={p.address}
                      onChange={p.onTypeAddress}
                      onPick={p.onPickAddress}
                      picked={p.pickedAddr}
                      biasLat={p.biasLat} biasLng={p.biasLng}
                      localityHint={p.localityHint}
                      placeholder="Start typing your address"
                    />
                    {p.deliveryBlocked
                      ? <p className="text-sm text-red-700 mt-2">Delivery isn&rsquo;t available to that address — switch to Pickup, or change the address.</p>
                      : feeKnown
                        ? <p className="text-sm text-stone-600 mt-2">Delivery {p.deliveryFeeCents === 0 ? "is free for this order" : `fee ${money(p.deliveryFeeCents)}`}{p.fee?.etaMin ? ` · about ${p.fee.etaMin} min` : ""}. We arrange the courier once your food is ready.</p>
                        : p.address.trim().length >= 4
                          ? <p className="text-sm text-stone-500 mt-2">Checking delivery to that address…</p>
                          : <p className="text-sm text-stone-600 mt-2">Add your delivery address to continue.</p>}
                  </div>
                ) : (
                  <div className="rounded-xl bg-stone-200/40 px-3.5 py-3">
                    <div className={labelCls}>Pickup from</div>
                    <p className="text-[15px]">{p.restaurantAddress}</p>
                    <p className="text-sm text-stone-600 mt-0.5">We&rsquo;ll call your name when it&rsquo;s ready.</p>
                  </div>
                )}
              </div>
            </section>
          )}

          {step === 3 && (
            <section aria-label="Payment" className="pt-4">
              <button type="button" onClick={() => setSummaryOpen((v) => !v)} aria-expanded={summaryOpen}
                className="w-full flex items-center justify-between gap-3 min-h-11 py-2 text-left active:bg-stone-200/40 rounded-lg">
                <span className="text-[15px]">{p.cartCount} item{p.cartCount === 1 ? "" : "s"} · <span className="font-semibold tabular-nums">Total {money(p.grandTotal)}</span></span>
                <ChevronDown size={17} className={`text-stone-400 transition-transform duration-200 ${summaryOpen ? "rotate-180" : ""}`} />
              </button>
              {summaryOpen && <div className="pt-2 pb-1">{summaryRows}</div>}
              <div className="border-t border-stone-200/80 mt-3 pt-4">
                <div className={labelCls}>Card payment</div>
                <p className="text-sm text-stone-500">Payment is simulated in this phase — your food is only made once it goes through.</p>
                <p className="text-xs text-stone-500 mt-3">
                  <button type="button" onClick={() => p.onPay("decline")} className="inline-flex items-center min-h-11 px-1 underline underline-offset-2">Simulate a declined card</button>
                </p>
              </div>
            </section>
          )}
        </div>

        {/* Desktop: sticky summary panel with the step's action. */}
        <aside className="hidden lg:block sticky top-6" aria-label="Order summary">
          <h2 className="font-display text-lg leading-tight mb-3">Summary</h2>
          {summaryRows}
          <div className="mt-5">{primaryBtn("w-full")}</div>
          {step === 3 && (
            <p className="text-xs text-stone-500 mt-2.5 text-center">
              <button type="button" onClick={() => p.onPay("decline")} className="inline-flex items-center min-h-11 px-1 underline underline-offset-2">Simulate a declined card</button>
            </p>
          )}
        </aside>
      </div>

      {/* Phone/tablet: sticky bottom bar — total + the step's action,
          always visible above the safe area while items scroll. */}
      <div className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-stone-200" style={{ paddingBottom: "env(safe-area-inset-bottom)" }}>
        <div className="max-w-3xl mx-auto px-4 sm:px-5 py-3 flex items-center gap-3">
          <div className="shrink-0">
            <div className="text-[11px] uppercase tracking-wide text-stone-500 leading-none">Total</div>
            <div className="font-semibold text-lg tabular-nums leading-tight" data-bar-total>{money(p.grandTotal)}</div>
          </div>
          {primaryBtn("flex-1")}
        </div>
      </div>
    </div>
  );
}
