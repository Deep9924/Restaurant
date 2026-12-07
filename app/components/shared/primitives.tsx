"use client";

/* ---- Shared visual system: one button set, one input, one card.
   Pressed states are per colour family (active:bg-*), not just scale —
   the rule carried over from the user's other apps. ---- */
export const btnDark = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-stone-900 text-white text-sm font-medium transition duration-150 hover:bg-stone-800 active:bg-stone-700 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
export const btnOutline = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-white border border-stone-300 text-sm font-medium text-stone-800 transition duration-150 hover:border-stone-400 active:bg-stone-100 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
export const btnDanger = "inline-flex items-center justify-center gap-2 min-h-11 px-4 rounded-xl bg-red-700 text-white text-sm font-medium transition duration-150 hover:bg-red-800 active:bg-red-900 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100";
export const btnSm = "inline-flex items-center justify-center gap-1.5 min-h-10 px-3 rounded-lg text-sm font-medium transition duration-150 active:scale-[0.97] disabled:opacity-40 disabled:active:scale-100";
export const btnSmDark = `${btnSm} bg-stone-900 text-white hover:bg-stone-800 active:bg-stone-700`;
export const btnSmOutline = `${btnSm} bg-white border border-stone-300 text-stone-800 hover:border-stone-400 active:bg-stone-100`;
export const btnSmGhost = `${btnSm} text-stone-500 hover:text-stone-800 hover:bg-stone-100 active:bg-stone-200`;
export const cardCls = "bg-white border border-stone-200 rounded-2xl shadow-[0_1px_2px_rgba(28,25,23,0.05)] min-w-0";
export const inputCls = "w-full min-h-11 border border-stone-300 rounded-xl px-3.5 py-2.5 bg-white text-base text-stone-900 placeholder:text-stone-400 outline-none transition duration-150 focus:border-stone-500 focus:ring-2 focus:ring-stone-900/10";
export const labelCls = "block text-sm font-medium text-stone-700 mb-1.5";
export const sectionTitleCls = "text-xs font-semibold uppercase tracking-[0.08em] text-stone-500";

/* ---- Loading skeletons ---- */
export function SkeletonRows({ rows = 3, dark = false }: { rows?: number; dark?: boolean }) {
  return (
    <div className="grid gap-3" aria-hidden="true">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className={`${dark ? "skeleton-dark" : "skeleton"} h-24 w-full`} />
      ))}
    </div>
  );
}
