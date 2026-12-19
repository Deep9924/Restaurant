"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Star, Bike, MapPin } from "lucide-react";
import { money } from "@/components/shared/format";
import { SuggestBox } from "@/components/shared/SuggestBox";
import type { MarketSuggestion } from "@/lib/services/search";

interface Card {
  slug: string; name: string; tagline: string; cuisine: string; area: string; address: string;
  coverUrl: string; logoUrl: string; primaryColor: string; themePreset: string;
  featured: boolean; openNow: boolean; hoursLabel: string; deliveryAvailable: boolean;
  sitePath: string;
}
interface DishHit { slug: string; restaurantName: string; name: string; priceCents: number; photoUrl: string }
interface SpecialHit extends DishHit { regularPriceCents: number; promoName: string }
interface MarketData { featured: Card[]; restaurants: Card[]; dishResults: DishHit[]; specials: SpecialHit[]; query: string }

// Card language mirrors the user's LocalEvents event cards: photo-led
// (2:1), soft chips (pale tint, dark sentence-case text, thin ring — no
// solid fills), semibold name, one muted meta line.
const chipCls = "inline-flex items-center gap-1 text-[11px] font-medium bg-stone-100 text-stone-700 ring-1 ring-stone-900/5 px-2 py-0.5 rounded-full";

function RestaurantCard({ c }: { c: Card }) {
  return (
    <a href={c.sitePath} data-preset={c.themePreset}
      className="block bg-white rounded-2xl border border-stone-200/70 shadow-card overflow-hidden transition duration-150 hover:border-stone-300 active:scale-[0.99]">
      <span className="relative block">
        {c.coverUrl
          ? <img src={c.coverUrl} alt="" className="w-full aspect-[2/1] object-cover" loading="lazy" />
          : <span className="block w-full aspect-[2/1]" style={{ background: c.primaryColor }} />}
        {c.featured && (
          <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1 bg-amber-50 text-amber-800 ring-1 ring-amber-500/50 text-[11px] font-semibold px-2 py-1 rounded-md">
            <Star className="w-3 h-3 text-amber-500" fill="currentColor" /> Featured
          </span>
        )}
      </span>
      <span className="block p-3.5">
        <span className="flex flex-wrap gap-1.5">
          {c.cuisine && <span className={chipCls}>{c.cuisine}</span>}
          {c.area && <span className={chipCls}>{c.area}</span>}
          {c.deliveryAvailable && <span className={chipCls}><Bike className="w-3 h-3" /> Delivery</span>}
        </span>
        <span className="flex items-center gap-2 mt-2 min-w-0">
          {c.logoUrl
            ? <img src={c.logoUrl} alt="" className="w-6 h-6 rounded-md object-cover shrink-0" />
            : <span className="w-6 h-6 rounded-md flex items-center justify-center text-white text-xs font-display shrink-0" style={{ background: c.primaryColor }} aria-hidden>{c.name.charAt(0)}</span>}
          <span className="font-semibold text-base leading-tight truncate">{c.name}</span>
        </span>
        <span className="flex items-center gap-1.5 mt-1 text-[13px] text-stone-500 min-w-0">
          <span className={`w-2 h-2 rounded-full shrink-0 ${c.openNow ? "bg-emerald-500" : "bg-stone-300"}`} aria-hidden />
          <span className="truncate">{c.hoursLabel}{c.tagline ? ` · ${c.tagline}` : ""}</span>
        </span>
      </span>
    </a>
  );
}

function DishCard({ d }: { d: SpecialHit | DishHit }) {
  const special = "regularPriceCents" in d && d.regularPriceCents > d.priceCents;
  return (
    <a href={`/site/${d.slug}`} className="block bg-white rounded-2xl border border-stone-200/70 shadow-card overflow-hidden transition duration-150 hover:border-stone-300 active:scale-[0.99]">
      <span className="relative block">
        {d.photoUrl
          ? <img src={d.photoUrl} alt="" className="w-full aspect-[2/1] object-cover" loading="lazy" />
          : <span className="block w-full aspect-[2/1] bg-stone-100" />}
        {special && (
          <span className="absolute top-2.5 left-2.5 inline-flex items-center text-[11px] font-semibold bg-red-50 text-red-700 ring-1 ring-red-600/25 px-2 py-1 rounded-md">{(d as SpecialHit).promoName}</span>
        )}
      </span>
      <span className="block p-3.5">
        <span className="flex items-baseline justify-between gap-2">
          <span className="font-semibold text-[15px] leading-snug truncate">{d.name}</span>
          {special
            ? <span className="shrink-0 text-right"><span className="text-xs text-stone-400 line-through tabular-nums mr-1.5">{money((d as SpecialHit).regularPriceCents)}</span><span className="font-semibold tabular-nums text-red-700">{money(d.priceCents)}</span></span>
            : <span className="font-semibold tabular-nums shrink-0">{money(d.priceCents)}</span>}
        </span>
        <span className="block text-[13px] text-stone-500 mt-0.5 truncate">{d.restaurantName}</span>
      </span>
    </a>
  );
}

export default function MarketplaceHome() {
  const [q, setQ] = useState("");
  const [data, setData] = useState<MarketData | null>(null);
  const seq = useRef(0);

  const load = useCallback(async (query: string) => {
    const mine = ++seq.current;
    const res = await fetch(`/api/marketplace?q=${encodeURIComponent(query)}`);
    const d = (await res.json().catch(() => null)) as MarketData | null;
    if (mine === seq.current && d) setData(d);
  }, []);
  useEffect(() => { load(""); }, [load]);
  useEffect(() => {
    const t = setTimeout(() => load(q), 250);
    return () => clearTimeout(t);
  }, [q, load]);

  const fetchSuggestions = useCallback(async (query: string) => {
    const res = await fetch(`/api/marketplace/suggest?q=${encodeURIComponent(query)}`);
    const d = (await res.json().catch(() => null)) as { suggestions?: MarketSuggestion[] } | null;
    return d?.suggestions ?? [];
  }, []);

  const searching = q.trim().length > 0;
  const cuisines = [...new Set((data?.restaurants ?? []).map((c) => c.cuisine).filter(Boolean))];

  return (
    <main className="min-h-dvh bg-[#faf8f5]">
      <header className="bg-white/95 backdrop-blur border-b border-stone-200 sticky top-0 z-40">
        <div className="max-w-[1440px] mx-auto px-4 lg:px-8 py-3 flex items-center gap-2.5">
          <span className="w-8 h-8 rounded-lg bg-[#b3401e] text-white flex items-center justify-center font-display shrink-0" aria-hidden>T</span>
          <div>
            <div className="font-display text-base leading-tight">TableTap</div>
            <div className="text-xs text-stone-500">Order from local restaurants</div>
          </div>
          <a href="/staff" className="ml-auto text-sm text-stone-500 underline underline-offset-2 shrink-0 inline-flex items-center min-h-11 px-1">Restaurant sign in</a>
        </div>
      </header>

      <div className="max-w-[1440px] mx-auto px-4 lg:px-8">
        <div className="pt-7 lg:pt-12 pb-1 text-center lg:text-left">
          <h1 className="font-display text-2xl sm:text-[28px] lg:text-4xl leading-tight">What are you craving?</h1>
          <p className="text-stone-500 mt-1 text-sm">Search a restaurant, a cuisine, or a dish.</p>
        </div>

        <div className="max-w-xl mx-auto lg:mx-0 lg:max-w-2xl mt-4 lg:mt-6">
          <SuggestBox<MarketSuggestion>
            placeholder="Try “burger”, “coffee”, or a place you love"
            ariaLabel="Search restaurants and dishes"
            fetchSuggestions={fetchSuggestions}
            onQueryChange={setQ}
            onExact={(exact) => setQ(exact)}
            onSelect={(s) => {
              if (s.type === "cuisine" && s.cuisine) { setQ(s.cuisine); return; }
              if (s.slug) window.location.href = `/site/${s.slug}`;
            }}
            renderSuggestion={(s) => (
              <span className="flex items-center gap-3 min-w-0">
                {s.photoUrl
                  ? <img src={s.photoUrl} alt="" className="w-10 h-10 rounded-lg object-cover shrink-0" loading="lazy" />
                  : <span className="w-10 h-10 rounded-lg bg-stone-100 shrink-0" aria-hidden />}
                <span className="flex-1 min-w-0">
                  <span className="block font-medium text-[15px] truncate">{s.label}</span>
                  <span className="block text-xs text-stone-500 truncate">{s.type === "dish" ? `${s.sublabel} · dish` : s.sublabel}</span>
                </span>
                {s.type === "dish" && s.priceCents !== undefined && (
                  s.regularPriceCents && s.regularPriceCents > s.priceCents
                    ? <span className="shrink-0 text-right"><span className="block text-xs text-stone-400 line-through tabular-nums">{money(s.regularPriceCents)}</span><span className="block font-semibold tabular-nums text-red-700">{money(s.priceCents)}</span></span>
                    : <span className="font-semibold tabular-nums shrink-0">{money(s.priceCents)}</span>
                )}
              </span>
            )}
          />
        </div>

        {data && cuisines.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2 justify-center lg:justify-start" aria-label="Browse by cuisine">
            <button type="button" onClick={() => setQ("")} aria-pressed={!searching}
              className={`min-h-11 px-4 rounded-lg text-sm font-medium border transition duration-150 ${!searching ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-700 border-stone-200"}`}>All</button>
            {cuisines.map((cuisine) => (
              <button key={cuisine} type="button" onClick={() => setQ(cuisine)} aria-pressed={q.trim() === cuisine}
                className={`min-h-11 px-4 rounded-lg text-sm font-medium border transition duration-150 ${q.trim() === cuisine ? "bg-stone-900 text-white border-stone-900" : "bg-white text-stone-700 border-stone-200"}`}>{cuisine}</button>
            ))}
          </div>
        )}

        {!data ? (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5 mt-8 lg:mt-12" aria-label="Loading">
            <div className="skeleton h-56 w-full" /><div className="skeleton h-56 w-full" /><div className="skeleton h-56 w-full" />
          </div>
        ) : (
          <>
            {searching && data.dishResults.length > 0 && (
              <section className="mt-8 lg:mt-12" aria-label="Dishes">
                <h2 className="font-display text-lg lg:text-xl mb-3 lg:mb-4">Serving “{q.trim()}”</h2>
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5">
                  {data.dishResults.map((d) => <DishCard key={`${d.slug}-${d.name}`} d={d} />)}
                </div>
              </section>
            )}

            {!searching && data.featured.length > 0 && (
              <section className="mt-8 lg:mt-12" aria-label="Featured restaurants">
                <h2 className="font-display text-lg lg:text-xl mb-3 lg:mb-4">Featured</h2>
                <div className="flex lg:grid lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5 overflow-x-auto lg:overflow-visible no-scrollbar snap-x pb-1 -mx-4 px-4 lg:mx-0 lg:px-0">
                  {data.featured.map((c) => (
                    <div key={c.slug} className="w-72 lg:w-auto shrink-0 snap-start"><RestaurantCard c={c} /></div>
                  ))}
                </div>
              </section>
            )}

            {!searching && data.specials.length > 0 && (
              <section className="mt-8 lg:mt-12" aria-label="Today's specials">
                <h2 className="font-display text-lg lg:text-xl mb-3 lg:mb-4">Today&apos;s specials</h2>
                <div className="flex lg:grid lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5 overflow-x-auto lg:overflow-visible no-scrollbar snap-x pb-1 -mx-4 px-4 lg:mx-0 lg:px-0">
                  {data.specials.map((d) => (
                    <div key={`${d.slug}-${d.name}`} className="w-60 lg:w-auto shrink-0 snap-start"><DishCard d={d} /></div>
                  ))}
                </div>
              </section>
            )}

            <section className="mt-8 lg:mt-12 pb-16" aria-label="Restaurants">
              <h2 className="font-display text-lg lg:text-xl mb-3 lg:mb-4">{searching ? "Restaurants" : "All restaurants"}</h2>
              {data.restaurants.length === 0 ? (
                <p className="text-stone-500 text-[15px] bg-white border border-stone-200/70 rounded-2xl p-5">
                  Nothing matches “{q.trim()}” yet. Try a dish name, a cuisine, or a restaurant name.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 lg:gap-5">
                  {data.restaurants.map((c) => <RestaurantCard key={c.slug} c={c} />)}
                </div>
              )}
            </section>

            <p className="pb-4 text-center lg:text-left text-xs text-stone-400 flex items-center justify-center lg:justify-start gap-1">
              <MapPin className="w-3.5 h-3.5" /> Regina, Saskatchewan · More cities as restaurants join
            </p>
            <nav className="pb-10 flex flex-wrap justify-center lg:justify-start gap-x-4 gap-y-1 text-xs text-stone-400" aria-label="Restaurant screens">
              <a href="/staff" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">Staff</a>
              <a href="/kitchen" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">Kitchen</a>
              <a href="/pos" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">POS</a>
              <a href="/owner" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">Owner</a>
              <a href="/pair" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">Add a screen</a>
              <a href="/admin" className="underline underline-offset-2 inline-flex items-center min-h-11 px-1">Platform admin</a>
            </nav>
          </>
        )}
      </div>
    </main>
  );
}
