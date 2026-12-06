"use client";
import { Plus } from "lucide-react";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import { QtyStepper } from "@/components/shared/QtyStepper";
import type { MenuItem } from "@/lib/client/types";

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
    <div className={`${cardCls} relative flex gap-3.5 p-3 w-full transition duration-150 ${soldOut ? "" : "active:bg-stone-50"}`}>
      <button onClick={() => !soldOut && onOpen(item)} className="flex gap-3.5 flex-1 min-w-0 text-left" aria-label={item.name}>
        {item.photoUrl && (
          <span className="relative shrink-0">
            <img src={item.photoUrl} alt={item.name} loading="lazy" className={`w-[104px] h-[104px] rounded-xl object-cover ${soldOut ? "grayscale" : ""}`} />
            {soldOut && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
          </span>
        )}
        <span className="flex-1 min-w-0 py-0.5">
          <span className="flex justify-between items-baseline gap-3">
            <span className="font-semibold text-[15px] leading-snug">{item.name}</span>
            <span className="font-semibold tabular-nums shrink-0">{money(item.priceCents)}</span>
          </span>
          <span className="block text-sm text-stone-500 mt-1 leading-snug line-clamp-2">{item.description}</span>
          {(item.tags.length > 0 || item.spiceLevel > 0) && (
            <span className="flex flex-wrap gap-1.5 mt-2">
              {item.tags.map((t) => <span key={t} className="text-[11px] font-medium bg-stone-100 text-stone-600 px-2 py-0.5 rounded-full capitalize">{t}</span>)}
              {item.spiceLevel > 0 && <span className="text-[11px] font-medium bg-red-50 text-red-700 px-2 py-0.5 rounded-full">{item.spiceLevel > 1 ? "Extra spicy" : "Spicy"}</span>}
            </span>
          )}
          {item.allergens.length > 0 && <span className="block text-xs text-stone-400 mt-1.5">Contains: {item.allergens.join(", ")}</span>}
          {inCartQty > 0 && (
            <span className="inline-block mt-2 text-[11px] font-semibold bg-stone-900 text-white px-2 py-0.5 rounded-full">{inCartQty} in your order</span>
          )}
        </span>
      </button>
      {canOrder && !soldOut && !hasOptions && (
        <span className="absolute bottom-3 right-3">
          {plainLineKey
            ? <QtyStepper small qty={inCartQty} onQty={(q) => onQuickQty(plainLineKey, q)} />
            : (
              <button type="button" aria-label={`Add ${item.name}`}
                className="w-9 h-9 rounded-xl bg-stone-900 text-white flex items-center justify-center transition duration-150 active:scale-90 active:bg-stone-700"
                onClick={() => onQuickQty(null, 1)}>
                <Plus className="w-5 h-5" />
              </button>
            )}
        </span>
      )}
    </div>
  );
}
