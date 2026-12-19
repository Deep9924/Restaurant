"use client";
import { ChevronRight } from "lucide-react";
import { money } from "@/components/shared/format";

/* Compact one-line cart bar: count + total + the single next step.
   The full line list, steppers and the name field live in the review
   sheet this bar opens. */
export function CartBar({ cartCount, cartTotal, brand, onReview, subLabel, wide }: {
  cartCount: number; cartTotal: number; brand: string; onReview: () => void;
  /** Defaults to the dine-in wording; the website flow passes its own
      (there, tax is calculated in the review sheet, not on a table bill). */
  subLabel?: string;
  /** Website ordering sits in a wider column than the guest table page. */
  wide?: boolean;
}) {
  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 animate-rise">
      <div className={`${wide ? "max-w-3xl" : "max-w-md sm:max-w-2xl lg:max-w-6xl xl:max-w-[1280px]"} mx-auto px-3 lg:px-6`} style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}>
        <button onClick={onReview}
          className="btn-brand w-full bg-stone-900 text-white rounded-2xl pl-5 pr-2.5 py-2.5 shadow-[0_-4px_24px_rgba(28,25,23,0.25)] flex items-center gap-3 text-left transition duration-150 active:scale-[0.99]">
          <span className="flex-1 min-w-0">
            <span className="block font-semibold leading-tight">{cartCount} item{cartCount === 1 ? "" : "s"} · {money(cartTotal)}</span>
            <span className="block text-[13px] text-stone-400 leading-tight">{subLabel ?? "Tax added on the bill"}</span>
          </span>
          <span className="inline-flex items-center gap-1 min-h-11 pl-4 pr-3 rounded-xl font-semibold text-[15px] shrink-0" style={{ background: brand }}>
            Review order <ChevronRight className="w-4 h-4" />
          </span>
        </button>
      </div>
    </div>
  );
}
