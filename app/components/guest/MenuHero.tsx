"use client";
import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cardCls } from "@/components/shared/primitives";
import type { GuestState } from "@/lib/client/types";

export function MenuHero({ restaurant: r, tableLabel, sessionOpen, msg, infoCard }: {
  restaurant: GuestState["restaurant"]; tableLabel: string; sessionOpen: boolean; msg: string;
  /** Website ordering passes its own slim status row (open state +
      hours panel + the address, once) to replace the table-flow card.
      The guest table flow passes nothing and renders exactly as before. */
  infoCard?: ReactNode;
}) {
  const brand = r.primaryColor;
  return (
    <>
      <header className="relative">
        {r.coverUrl
          ? <img src={r.coverUrl} alt="" className="w-full h-44 sm:h-52 lg:h-72 object-cover" />
          : <div className="w-full h-44 sm:h-52 lg:h-72" style={{ background: brand }} />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-5 lg:px-6 pb-9 lg:pb-12">
          <h1 className="font-display text-[28px] sm:text-[32px] lg:text-[40px] leading-tight text-white">{r.name}</h1>
          <p className="text-sm text-white/85 mt-1">{r.tagline}</p>
        </div>
      </header>

      <div className="px-4 lg:px-6 -mt-5 relative z-10">
        {infoCard ?? (
          <div className={`${cardCls} shadow-[0_8px_24px_rgba(28,25,23,0.10)] px-4 py-3.5 flex items-center gap-3`}>
            <div className="min-w-0">
              <div className="font-display text-base leading-tight">{tableLabel}</div>
              <div className="text-xs text-stone-500 truncate">{r.address}</div>
            </div>
            <div className="ml-auto flex items-center gap-2 shrink-0">
              <span className={`w-2.5 h-2.5 rounded-full ${sessionOpen ? "bg-emerald-500" : "bg-amber-500"}`} />
              <span className="text-sm font-medium">{sessionOpen ? "Ordering open" : "Menu only"}</span>
            </div>
          </div>
        )}
        {!sessionOpen && <p className="mt-3 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5">You can browse the menu. Ask staff to start your table when you are ready to order.</p>}
        {msg && <p className="mt-3 text-sm bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-xl px-3.5 py-2.5 flex items-start gap-2 animate-rise"><Check className="w-4 h-4 mt-0.5" /><span>{msg}</span></p>}
      </div>
    </>
  );
}
