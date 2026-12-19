"use client";
import type { MenuCategory } from "@/lib/client/types";

export function CategoryRail({ menu, activeCat, brand, onSelect }: {
  menu: MenuCategory[]; activeCat: number | null; brand: string; onSelect: (id: number) => void;
}) {
  return (
    <nav aria-label="Menu categories" className="sticky top-0 z-30 bg-[#faf8f5]/95 backdrop-blur px-4 lg:px-6 py-2.5 mt-3 flex gap-2 overflow-x-auto no-scrollbar border-b border-stone-200/70">
      {menu.map((c) => {
        const active = (activeCat ?? menu[0]?.id) === c.id;
        return (
          <a key={c.id} href={`#cat-${c.id}`} onClick={() => onSelect(c.id)} aria-current={active ? "true" : undefined}
            className={`inline-flex items-center min-h-11 whitespace-nowrap px-3.5 rounded-full text-sm font-medium transition duration-150 ${active ? "text-white" : "bg-white border border-stone-200 text-stone-700"}`}
            style={active ? { background: brand } : undefined}>{c.name}</a>
        );
      })}
    </nav>
  );
}
