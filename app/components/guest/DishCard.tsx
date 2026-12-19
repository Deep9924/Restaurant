"use client";
import { Plus } from "lucide-react";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import { unitPriceOf, type MenuItem } from "@/lib/client/types";

export function DishCard({ item, canOrder, inCartQty, plainLineKey, onOpen, onQuickQty }: {
  item: MenuItem;
  /** False while no session is open: cards still open for browsing,
      but no add/stepper controls are shown. */
  canOrder: boolean;
  /** Total quantity of this dish already in the cart (all variants). */
  inCartQty: number;
  /** When the dish has no modifier groups, the key of its single plain
      cart line — the card stepper edits that line directly. */
  plainLineKey: string | null;
  onOpen: (item: MenuItem) => void;
  onQuickQty: (key: string | null, qty: number) => void;
}) {
  const soldOut = item.is86ed === 1;
  const hasOptions = item.modifierGroups.length > 0;
  return (
    <div className={`${cardCls} flex flex-col p-3 lg:p-4 w-full transition duration-150 ${soldOut ? "" : "active:bg-stone-50"}`}>
      <button onClick={() => !soldOut && onOpen(item)} className="flex gap-3.5 flex-1 min-w-0 w-full text-left" aria-label={item.name}>
        {item.photoUrl && (
          <span className="relative shrink-0">
            <img src={item.photoUrl} alt={item.name} loading="lazy" width={104} height={104} className={`w-[104px] h-[104px] lg:w-[120px] lg:h-[120px] aspect-square rounded-xl object-cover ${soldOut ? "grayscale" : ""}`} />
            {soldOut && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
          </span>
        )}
        <span className="flex-1 min-w-0 py-0.5">
          <span className="flex justify-between items-baseline gap-3">
            <span className="font-semibold text-[15px] leading-snug">{item.name}</span>
            {item.promo
              ? <span className="shrink-0 text-right"><span className="block text-xs text-stone-400 line-through tabular-nums">{money(item.priceCents)}</span><span className="block font-semibold tabular-nums text-red-700">{money(unitPriceOf(item))}</span></span>
              : <span className="font-semibold tabular-nums shrink-0">{money(item.priceCents)}</span>}
          </span>
          <span className="block text-sm text-stone-500 mt-1 leading-snug line-clamp-2">{item.description}</span>
          {(item.tags.length > 0 || item.spiceLevel > 0 || item.promo || item.isChefSpecial === 1 || item.isNew) && (
            <span className="flex flex-wrap gap-1.5 mt-2">
              {item.promo && <span className="text-[11px] font-semibold bg-red-50 text-red-700 ring-1 ring-red-600/25 px-2 py-0.5 rounded-full">{item.promo.name}</span>}
              {item.isChefSpecial === 1 && <span className="text-[11px] font-semibold bg-amber-50 text-amber-800 ring-1 ring-amber-500/40 px-2 py-0.5 rounded-full">Chef&apos;s special</span>}
              {item.isNew && <span className="text-[11px] font-semibold bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/25 px-2 py-0.5 rounded-full">New</span>}
              {item.tags.filter((t) => !(item.isNew && t.toLowerCase() === "new")).map((t) => <span key={t} className="text-[11px] font-medium bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full capitalize">{t}</span>)}
              {item.spiceLevel > 0 && <span className="text-[11px] font-medium bg-red-50 text-red-700 px-2 py-0.5 rounded-full">{item.spiceLevel > 1 ? "Extra spicy" : "Spicy"}</span>}
            </span>
          )}
          {item.allergens.length > 0 && <span className="block text-xs text-stone-500 mt-1.5">Contains: {item.allergens.join(", ")}</span>}
        </span>
      </button>

      {/* Add / quantity lives on a bottom row of the card — where the
          thumb already is while scrolling the menu. Simple dishes get a
          one-tap Add that becomes a stepper in place; dishes with options
          open the sheet from the same row. */}
      {canOrder && !soldOut && (
        <div className="flex items-center gap-2.5 border-t border-stone-100 mt-2.5 pt-2.5">
          {hasOptions && inCartQty > 0 && (
            <span className="text-[11px] font-semibold bg-stone-900 text-white px-2 py-0.5 rounded-full">{inCartQty} in your order</span>
          )}
          <span className="ml-auto">
            {!hasOptions && plainLineKey ? (
              <QtyStepper small qty={inCartQty} onQty={(q) => onQuickQty(plainLineKey, q)} />
            ) : !hasOptions ? (
              <button type="button" aria-label={`Add ${item.name}`}
                className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg bg-stone-900 text-white text-sm font-medium transition duration-150 active:scale-[0.97] active:bg-stone-700"
                onClick={() => onQuickQty(null, 1)}>
                <Plus className="w-4 h-4" /> Add
              </button>
            ) : (
              <button type="button" aria-label={`Add ${item.name} — choose options`}
                className="inline-flex items-center gap-1.5 min-h-11 px-4 rounded-lg bg-stone-900 text-white text-sm font-medium transition duration-150 active:scale-[0.97] active:bg-stone-700"
                onClick={() => onOpen(item)}>
                <Plus className="w-4 h-4" /> Add
              </button>
            )}
          </span>
        </div>
      )}
    </div>
  );
}
