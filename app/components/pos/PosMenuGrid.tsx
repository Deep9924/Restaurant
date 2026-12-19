"use client";
import { money } from "@/components/shared/format";
import { cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { unitPriceOf, type MenuCategory, type MenuItem } from "@/lib/client/types";

export type PosCartLine = { itemId: number; qty: number };

export function PosMenuGrid({ menu, cart, onAdd }: {
  menu: MenuCategory[]; cart: PosCartLine[]; onAdd: (item: MenuItem) => void;
}) {
  return (
    <div className="grid gap-5">
      {menu.map((c) => (
        <section key={c.id}>
          <h2 className={`${sectionTitleCls} mb-2.5`}>{c.name}</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5">
            {c.items.map((i) => {
              const inCart = cart.find((l) => l.itemId === i.id)?.qty ?? 0;
              return (
                <button key={i.id} disabled={i.is86ed === 1}
                  onClick={() => onAdd(i)}
                  className={`${cardCls} relative p-2.5 text-left transition duration-150 active:scale-[0.98] disabled:active:scale-100 ${i.is86ed === 1 ? "opacity-50" : ""}`}>
                  {i.photoUrl && (
                    <span className="relative block mb-2">
                      <img src={i.photoUrl} alt="" loading="lazy" className={`w-full h-24 object-cover rounded-lg ${i.is86ed === 1 ? "grayscale" : ""}`} />
                      {inCart > 0 && <span className="absolute top-1.5 right-1.5 min-w-6 h-6 px-1 rounded-full bg-stone-900 text-white text-xs font-bold flex items-center justify-center tabular-nums">{inCart}</span>}
                      {i.is86ed === 1 && <span className="absolute inset-0 flex items-center justify-center"><span className="bg-stone-900/85 text-white text-[11px] font-semibold px-2 py-1 rounded-md">Sold out</span></span>}
                    </span>
                  )}
                  <div className="text-sm font-medium leading-snug min-h-10">{i.name}</div>
                  <div className="text-sm text-stone-500 tabular-nums">{i.promo ? <><span className="line-through mr-1.5">{money(i.priceCents)}</span><span className="text-red-700 font-medium">{money(unitPriceOf(i))}</span></> : money(i.priceCents)}</div>
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </div>
  );
}
