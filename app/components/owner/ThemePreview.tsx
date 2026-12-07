"use client";
import { presetOf } from "@/lib/theme";
import { money } from "@/components/shared/format";

/** Live mini-preview of the guest menu under the branding being edited
    (scope §20): same preset attribute and colour usage as the real menu,
    so what the owner sees here is what guests get. */
export function ThemePreview({ name, tagline, coverUrl, primaryColor, preset, dishes }: {
  name: string; tagline: string; coverUrl: string; primaryColor: string; preset: string;
  dishes: { name: string; priceCents: number }[];
}) {
  const p = presetOf(preset);
  return (
    <div data-preset={p.id} style={{ fontFamily: p.fontBody }}
      className="rounded-2xl border border-stone-200 overflow-hidden bg-[#faf8f5] max-w-sm" aria-label="Menu preview">
      <div className="relative">
        {coverUrl
          ? <img src={coverUrl} alt="" className="w-full h-24 object-cover" />
          : <div className="w-full h-24" style={{ background: primaryColor }} />}
        <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-black/20 to-transparent" />
        <div className="absolute inset-x-0 bottom-0 px-4 pb-3">
          <div className="font-display text-xl text-white leading-tight">{name || "Your restaurant"}</div>
          <div className="text-xs text-white/85">{tagline}</div>
        </div>
      </div>
      <div className="p-3.5 grid gap-2">
        {dishes.slice(0, 2).map((d) => (
          <div key={d.name} className="bg-white rounded-xl border border-stone-200/70 px-3 py-2.5 flex items-center gap-3">
            <span className="flex-1 min-w-0">
              <span className="block font-semibold text-sm truncate">{d.name}</span>
              <span className="block text-xs text-stone-500">{money(d.priceCents)}</span>
            </span>
            <span className="btn-brand text-white text-xs font-semibold rounded-full px-3 py-1.5" style={{ background: primaryColor }}>Add</span>
          </div>
        ))}
        <div className="btn-brand text-white text-sm font-semibold rounded-xl text-center py-2.5" style={{ background: primaryColor }}>
          View cart · {money(dishes.slice(0, 2).reduce((s, d) => s + d.priceCents, 0))}
        </div>
        <p className="text-[11px] text-stone-400 text-center">Preset: {p.label} — this is how your menu looks to guests</p>
      </div>
    </div>
  );
}
