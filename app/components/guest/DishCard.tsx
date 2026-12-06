"use client";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import type { MenuItem } from "@/lib/client/types";

export function DishCard({ item, interactive, onOpen }: {
  item: MenuItem; interactive: boolean; onOpen: (item: MenuItem) => void;
}) {
  const soldOut = item.is86ed === 1;
  const canOpen = interactive && !soldOut;
  return (
    <button onClick={() => canOpen && onOpen(item)}
      className={`${cardCls} flex gap-3.5 p-3 text-left w-full transition duration-150 ${canOpen ? "active:bg-stone-50" : "cursor-default"}`}>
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
      </span>
    </button>
  );
}
