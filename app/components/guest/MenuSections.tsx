"use client";
import { DishCard } from "@/components/guest/DishCard";
import type { MenuCategory, MenuItem } from "@/lib/client/types";

// Auto-surfaced menu sections (scope §22): whatever is special TODAY, in
// the restaurant's timezone, computed server-side into the menu payload —
// "Today's specials" (an active promotion), "Chef's specials" (the flag),
// "New" (the flag, until its date passes). A dish here still appears in its
// normal category below; sections render only when non-empty.
export function MenuSections({ menu, canOrder, wide = false, xl3 = false, inCartQty, plainKeyFor, onOpen, onQuickQty }: {
  menu: MenuCategory[];
  canOrder: boolean;
  wide?: boolean;
  /** Guest table menu at xl has no cart rail, so its sections can
      run three columns; website ordering keeps two beside the cart. */
  xl3?: boolean;
  inCartQty: (itemId: number) => number;
  plainKeyFor: (item: MenuItem) => string | null;
  onOpen: (item: MenuItem) => void;
  onQuickQty: (item: MenuItem, key: string | null, qty: number) => void;
}) {
  const all = menu.flatMap((c) => c.items);
  const sections: { id: string; title: string; items: MenuItem[] }[] = [
    { id: "specials", title: "Today's specials", items: all.filter((i) => i.promo) },
    { id: "chef", title: "Chef's specials", items: all.filter((i) => i.isChefSpecial === 1) },
    { id: "new", title: "New", items: all.filter((i) => i.isNew) },
  ].filter((s) => s.items.length > 0);
  if (!sections.length) return null;
  return (
    <>
      {sections.map((s) => (
        <section key={s.id} id={`sec-${s.id}`} className="px-4 lg:px-6 mt-6 lg:mt-8 scroll-mt-20" aria-label={s.title}>
          <h2 className="font-display text-[22px] leading-tight mb-3">{s.title}</h2>
          <div className={`grid gap-3 lg:gap-4 ${wide ? "sm:grid-cols-2" : ""} ${xl3 ? "xl:grid-cols-3" : ""}`}>
            {s.items.map((item) => (
              <DishCard key={`${s.id}-${item.id}`} item={item} canOrder={canOrder}
                inCartQty={inCartQty(item.id)} plainLineKey={plainKeyFor(item)}
                onOpen={onOpen}
                onQuickQty={(key, qty) => onQuickQty(item, key, qty)} />
            ))}
          </div>
        </section>
      ))}
    </>
  );
}
