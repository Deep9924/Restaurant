"use client";
import { btnSmOutline, cardCls } from "@/components/shared/primitives";
import { IconCheck } from "@/components/shared/icons";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

const SETUP_STEPS: [string, string][] = [
  ["business", "Business basics — name, address, tax rates"],
  ["branding", "Branding — colours and cover photo"],
  ["floor", "Floor — tables and sections"],
  ["perimeter", "Perimeter — ordering area set and tested"],
  ["menu", "Menu — at least five items with photos"],
  ["tablesQr", "Tables & QR stands printed"],
  ["staff", "Staff added with PINs"],
  ["payments", "Payments — test mode confirmed and split-bill choice made"],
  ["testRun", "Test run — a full order placed, approved, cooked and paid"],
  ["goLive", "Go live"],
];
const MANUAL_STEPS = new Set(["payments", "goLive"]);
/** Where each step is actually completed — the checklist sends the owner
    straight there instead of leaving them to guess which tab holds it. */
const STEP_TAB: Record<string, string> = {
  business: "settings", branding: "settings", floor: "tables", perimeter: "settings",
  menu: "menu", tablesQr: "tables", staff: "staff", payments: "settings",
};

export function SetupTab({ state, act, onGo }: { state: OwnerState; act: OwnerActFn; onGo: (tab: string) => void }) {
  return (
    <div className={`${cardCls} p-5 max-w-4xl`}>
      <h2 className="font-display text-lg mb-1">Setup checklist</h2>
      <p className="text-sm text-stone-500 mb-4">Steps tick themselves off as you complete them — use Go to jump straight to the right place. Payments and Go live are confirmed by you.</p>
      <div className="grid gap-2 xl:grid-cols-2">
        {SETUP_STEPS.map(([key, label], i) => (
          <div key={key} className={`flex items-center gap-3 text-sm border rounded-xl px-3.5 py-3 ${state.setup[key] ? "border-emerald-200 bg-emerald-50/50" : "border-stone-200"}`}>
            <span className={`w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold shrink-0 ${state.setup[key] ? "bg-emerald-600 text-white" : "bg-stone-100 text-stone-400"}`}>{state.setup[key] ? <IconCheck className="w-3.5 h-3.5" /> : i + 1}</span>
            <span className={state.setup[key] ? "font-medium" : "text-stone-600"}>{label}</span>
            {!state.setup[key] && STEP_TAB[key] && (
              <button onClick={() => onGo(STEP_TAB[key])} className={`${btnSmOutline} ml-auto shrink-0`}>Go</button>
            )}
            {!state.setup[key] && key === "testRun" && (
              <a href="/staff" target="_blank" rel="noreferrer" className={`${btnSmOutline} ml-auto shrink-0`}>Open staff screen</a>
            )}
            {MANUAL_STEPS.has(key) && !state.setup[key] && <button onClick={() => act({ action: "setupStep", step: key, done: true })} className={`${btnSmOutline} shrink-0 ${STEP_TAB[key] ? "" : "ml-auto"}`}>Confirm done</button>}
          </div>
        ))}
      </div>
    </div>
  );
}

export function setupDoneCount(state: OwnerState): number {
  return SETUP_STEPS.filter(([k]) => state.setup[k]).length;
}
