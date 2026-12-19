"use client";
import { Bell } from "lucide-react";
import { money } from "@/components/shared/format";
import { btnOutline } from "@/components/shared/primitives";

export type GuestView = "menu" | "orders" | "bill" | "done";

export function GuestNav({ view, dueCents, onView, onCallWaiter }: {
  view: GuestView; dueCents?: number; onView: (v: GuestView) => void; onCallWaiter: (reason: string) => void;
}) {
  return (
    <div className="flex items-center gap-2 px-4 lg:px-6 mt-4">
      <nav className="flex flex-1 lg:flex-none lg:w-[560px] bg-stone-200/60 rounded-xl p-1" aria-label="Views">
        {(["menu", "orders", "bill"] as const).map((v) => (
          <button key={v} onClick={() => onView(v)} className={`flex-1 min-h-11 px-1.5 rounded-lg text-[13px] min-[400px]:text-sm whitespace-nowrap transition duration-150 active:scale-[0.97] ${view === v ? "bg-white shadow-sm font-semibold text-stone-900" : "text-stone-600 font-medium"}`}>
            {v === "menu" ? "Menu" : v === "orders" ? "Table orders" : <>Bill & pay{dueCents ? <span className="tabular-nums font-semibold"> · {money(dueCents)}</span> : ""}</>}
          </button>
        ))}
      </nav>
      <button onClick={() => onCallWaiter("Help")} className={`${btnOutline} !min-h-[44px] px-3 lg:ml-auto`} aria-label="Call staff">
        <Bell className="w-5 h-5" /><span className="hidden min-[400px]:inline">Call staff</span>
      </button>
    </div>
  );
}
