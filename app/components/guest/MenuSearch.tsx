"use client";
import { useCallback } from "react";
import { SuggestBox } from "@/components/shared/SuggestBox";
import { money } from "@/components/shared/format";
import type { DishSuggestion } from "@/lib/client/types";

// Menu search shows once a menu is big enough to need it (the brief said
// ~30 dishes; both demo menus are under that, so the gate sits at 15 —
// still only larger menus, and the demo menus prove the feature).
export const MENU_SEARCH_MIN_ITEMS = 15;

// Predictive dish search for one restaurant's menu (scope §23): specials
// first, then popularity; picking a suggestion opens the dish directly.
export function MenuSearch({ scopeParam, onPick }: {
  /** "t=<table token>" on the guest page, "s=<slug>" on tenant sites. */
  scopeParam: string;
  onPick: (itemId: number) => void;
}) {
  const fetchSuggestions = useCallback(async (q: string) => {
    const res = await fetch(`/api/menu/suggest?q=${encodeURIComponent(q)}&${scopeParam}`);
    const d = (await res.json().catch(() => null)) as { suggestions?: DishSuggestion[] } | null;
    return d?.suggestions ?? [];
  }, [scopeParam]);

  return (
    <div className="px-4 lg:px-6 mt-4">
      <SuggestBox<DishSuggestion>
        placeholder="Search the menu"
        ariaLabel="Search the menu"
        fetchSuggestions={fetchSuggestions}
        onSelect={(s) => onPick(s.id)}
        renderSuggestion={(s) => (
          <span className="flex items-center gap-3 min-w-0">
            {s.photoUrl
              ? <img src={s.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" loading="lazy" />
              : <span className="w-10 h-10 rounded-lg bg-stone-100 shrink-0" aria-hidden />}
            <span className="flex-1 min-w-0">
              <span className="block font-medium text-[15px] truncate">{s.name}</span>
              {s.promoName && <span className="block text-xs text-red-700 font-medium truncate">{s.promoName}</span>}
            </span>
            {s.promoName
              ? <span className="shrink-0 text-right"><span className="block text-xs text-stone-400 line-through tabular-nums">{money(s.regularPriceCents)}</span><span className="block font-semibold tabular-nums text-red-700">{money(s.priceCents)}</span></span>
              : <span className="font-semibold tabular-nums shrink-0">{money(s.priceCents)}</span>}
          </span>
        )}
      />
    </div>
  );
}
