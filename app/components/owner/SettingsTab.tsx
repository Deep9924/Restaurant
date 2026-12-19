"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dollarsToCents } from "@/components/shared/format";
import { btnDark, cardCls, inputCls } from "@/components/shared/primitives";
import { RadiusMap } from "@/components/owner/RadiusMap";
import { ThemePreview } from "@/components/owner/ThemePreview";
import { brandColourProblem, contrastRatio, THEME_PRESET_LIST } from "@/lib/theme";
import { notifySuccess } from "@/components/shared/notify";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function SettingsTab({ state, act, setMsg }: { state: OwnerState; act: OwnerActFn; setMsg: (m: string) => void }) {
  const r = state.restaurant;
  const [f, setF] = useState({
    name: r.name, tagline: r.tagline, address: r.address, phone: r.phone ?? "", primaryColor: r.primaryColor, accentColor: r.accentColor,
    coverUrl: r.coverUrl, reviewUrl: r.reviewUrl, gstBps: String(r.gstBps), pstBps: String(r.pstBps), liquorBps: String(r.liquorBps),
    perimeterLat: r.perimeterLat, perimeterLng: r.perimeterLng, perimeterRadiusM: String(r.perimeterRadiusM),
    logoUrl: r.logoUrl ?? "", cuisine: r.cuisine ?? "", area: r.area ?? "", themePreset: r.themePreset ?? "classic",
    hoursOpen: r.hours?.open ?? "", hoursClose: r.hours?.close ?? "",
  });
  const [listed, setListed] = useState(r.listed === 1);
  const [d, setD] = useState({
    driveOn: r.delivery.providers?.drive?.on ?? true, driveFee: String((r.delivery.providers?.drive?.feeCents ?? 850) / 100),
    uberOn: r.delivery.providers?.uber?.on ?? true, skipOn: r.delivery.providers?.skip?.on ?? true, skipFee: String((r.delivery.providers?.skip?.feeCents ?? 795) / 100),
    routingMode: r.delivery.routingMode ?? "cheapest",
    feeMode: r.delivery.feeMode ?? "pass", flatFee: String((r.delivery.flatFeeCents ?? 499) / 100),
    freeOver: r.delivery.freeOverCents ? String(r.delivery.freeOverCents / 100) : "",
    radiusKm: String(r.delivery.radiusKm ?? 8), prepPaddingMin: String(r.delivery.prepPaddingMin ?? 10),
  });
  const [splitAllowed, setSplitAllowed] = useState(r.split.allowed);
  const [reviewManual, setReviewManual] = useState(r.orderReviewMode === "manual");
  const [testingMode, setTestingMode] = useState(r.testingMode === 1);
  const [assistantOn, setAssistantOn] = useState(r.assistantEnabled === 1);
  const save = async () => {
    await act({
      action: "saveSettings", ...f,
      gstBps: Number(f.gstBps), pstBps: Number(f.pstBps), liquorBps: Number(f.liquorBps), perimeterRadiusM: Number(f.perimeterRadiusM),
      listed,
      hours: f.hoursOpen && f.hoursClose ? { open: f.hoursOpen, close: f.hoursClose } : undefined,
      orderReviewMode: reviewManual ? "manual" : "auto",
      testingMode,
      assistantEnabled: assistantOn,
      delivery: {
        providers: { drive: { on: d.driveOn, feeCents: dollarsToCents(d.driveFee || "8.50") }, uber: { on: d.uberOn }, skip: { on: d.skipOn, feeCents: dollarsToCents(d.skipFee || "7.95") } },
        routingMode: d.routingMode,
        feeMode: d.feeMode, flatFeeCents: dollarsToCents(d.flatFee || "4.99"),
        freeOverCents: d.freeOver.trim() ? dollarsToCents(d.freeOver) : null,
        radiusKm: Number(d.radiusKm), prepPaddingMin: Number(d.prepPaddingMin),
      },
      split: { allowed: splitAllowed },
    });
    setMsg("");
    notifySuccess("Settings saved.", "settings-saved");
  };
  const inp = inputCls;
  return (
    <div className="grid gap-4 xl:grid-cols-2 items-start text-sm">
      <section className={`${cardCls} p-5 xl:col-span-2`}>
        <h2 className="font-display text-base mb-3">Business & branding</h2>
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_360px] items-start">
        <div>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Restaurant name" aria-label="Restaurant name" className={inp} />
          <input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} placeholder="Tagline" aria-label="Tagline" className={inp} />
          <input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Address" aria-label="Address" className={`${inp} sm:col-span-2`} />
          <input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} placeholder="Phone (shown when a website guest taps “Talk to staff” in the chat)" aria-label="Phone" type="tel" autoComplete="tel" className={`${inp} sm:col-span-2`} />
          <input value={f.coverUrl} onChange={(e) => setF({ ...f, coverUrl: e.target.value })} placeholder="Cover photo URL" aria-label="Cover photo URL" className={`${inp} sm:col-span-2`} />
          <input value={f.logoUrl} onChange={(e) => setF({ ...f, logoUrl: e.target.value })} placeholder="Logo URL (square works best)" aria-label="Logo URL" className={`${inp} sm:col-span-2`} />
          <input value={f.reviewUrl} onChange={(e) => setF({ ...f, reviewUrl: e.target.value })} placeholder="Google review link" aria-label="Google review link" className={`${inp} sm:col-span-2`} />
          <label>Primary colour<input type="color" value={f.primaryColor} onChange={(e) => setF({ ...f, primaryColor: e.target.value })} className="ml-2 align-middle h-11 w-14 cursor-pointer" /></label>
          <label>Accent colour<input type="color" value={f.accentColor} onChange={(e) => setF({ ...f, accentColor: e.target.value })} className="ml-2 align-middle h-11 w-14 cursor-pointer" /></label>
        </div>
        {brandColourProblem(f.primaryColor)
          ? <p className="text-xs text-red-700 mt-2">{brandColourProblem(f.primaryColor)} Pick a deeper shade — white button text has to stay readable.</p>
          : contrastRatio(f.primaryColor, f.accentColor) < 1.6 && f.accentColor
            ? <p className="text-xs text-amber-700 mt-2">Heads up: your primary and accent colours are very close — chips and highlights that pair them may be hard to tell apart.</p>
            : null}
        </div>
        <div className="grid gap-3">
          <label className="min-w-0">Design preset
            <Select value={f.themePreset} onValueChange={(v) => setF({ ...f, themePreset: v })}>
              <SelectTrigger aria-label="Design preset"><SelectValue /></SelectTrigger>
              <SelectContent>
                {THEME_PRESET_LIST.map((p) => <SelectItem key={p.id} value={p.id}>{p.label} — {p.blurb}</SelectItem>)}
              </SelectContent>
            </Select></label>
          <div className="min-w-0">
            <span className="block mb-1.5">Live preview</span>
            <ThemePreview name={f.name} tagline={f.tagline} coverUrl={f.coverUrl} primaryColor={f.primaryColor} preset={f.themePreset}
              dishes={state.menu.flatMap((c) => c.items).slice(0, 2).map((i) => ({ name: i.name, priceCents: i.priceCents }))} />
          </div>
        </div>
        </div>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Marketplace listing</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={f.cuisine} onChange={(e) => setF({ ...f, cuisine: e.target.value })} placeholder="Cuisine (e.g. Wood-fired grill)" aria-label="Cuisine" className={inp} />
          <input value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })} placeholder="Area (e.g. Downtown Regina)" aria-label="Area" className={inp} />
          <label>Opens at<input type="time" value={f.hoursOpen} onChange={(e) => setF({ ...f, hoursOpen: e.target.value })} className={inp} /></label>
          <label>Closes at<input type="time" value={f.hoursClose} onChange={(e) => setF({ ...f, hoursClose: e.target.value })} className={inp} /></label>
        </div>
        <label className="flex gap-2.5 items-center cursor-pointer mt-3"><Switch checked={listed} onCheckedChange={setListed} aria-label="List this restaurant on the TableTap marketplace" /> List us on the TableTap marketplace</label>
        <p className="text-xs text-stone-400 mt-1">Listed restaurants appear in marketplace search — by name, cuisine, area, and the dishes on your menu. Your hours drive the Open / Closed badge.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Tax (Saskatchewan defaults)</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>GST (basis points)<input value={f.gstBps} onChange={(e) => setF({ ...f, gstBps: e.target.value })} className={inp} /></label>
          <label>PST (basis points)<input value={f.pstBps} onChange={(e) => setF({ ...f, pstBps: e.target.value })} className={inp} /></label>
          <label>Liquor tax (basis points)<input value={f.liquorBps} onChange={(e) => setF({ ...f, liquorBps: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">500 = 5%. Tips are calculated on the pre-tax subtotal.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Order review</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={reviewManual} onCheckedChange={setReviewManual} aria-label="Review each order before it fires to the kitchen" /> Review each order before it fires to the kitchen</label>
        <p className="text-xs text-stone-400 mt-1">{reviewManual
          ? "On: guest and website orders wait in Approvals until a staff member approves them. Nothing is charged or cooked before approval."
          : "Off (default): orders go straight to the kitchen the moment they're placed. Staff still see every order live and can void one before it's done — a paid website order refunds automatically."}</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Testing mode</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={testingMode} onCheckedChange={setTestingMode} aria-label="Testing mode — staff PIN not required" /> Testing mode — staff PIN not required</label>
        <p className="text-xs text-stone-400 mt-1">{testingMode
          ? "ON: staff enter by tapping their name — no PIN, no paired device needed. A banner shows on staff screens and every entry is logged. Turn this OFF when testing is done."
          : "Off: staff sign in with their PIN on a paired device, as normal."}</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">AI assistant</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={assistantOn} onCheckedChange={setAssistantOn} aria-label="AI assistant for guests" /> Guest assistant (“Ask {r.name}”)</label>
        <p className="text-xs text-stone-400 mt-1">Answers guest questions from your menu only — dishes, prices, today's specials, allergens. It never takes orders or payments, and it is rebuilt from your menu whenever you edit dishes, promotions or settings.</p>
        {state.assistant && (
          <p className="text-xs text-stone-400 mt-2">
            Answer engine: {state.assistant.providers.filter((p) => p.configured).map((p) => p.label).join(" → ") || "Local model (on this server)"}
            {state.assistant.providers.some((p) => !p.configured) && (
              <> · Not set up: {state.assistant.providers.filter((p) => !p.configured).map((p) => p.label).join(", ")}</>
            )}
            {state.assistant.recent.length > 0 && (
              <> · Last answer served by: {state.assistant.providers.find((p) => p.id === state.assistant!.recent[0].provider)?.label ?? state.assistant.recent[0].provider}</>
            )}
          </p>
        )}
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Ordering perimeter</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>Centre latitude<input value={f.perimeterLat} onChange={(e) => setF({ ...f, perimeterLat: e.target.value })} className={inp} /></label>
          <label>Centre longitude<input value={f.perimeterLng} onChange={(e) => setF({ ...f, perimeterLng: e.target.value })} className={inp} /></label>
          <label>Radius (metres)<input value={f.perimeterRadiusM} onChange={(e) => setF({ ...f, perimeterRadiusM: e.target.value })} className={inp} /></label>
        </div>
        {parseFloat(f.perimeterLat) && parseFloat(f.perimeterLng) ? (
          <div className="mt-3">
            <RadiusMap
              lat={parseFloat(f.perimeterLat)} lng={parseFloat(f.perimeterLng)}
              radiusM={Number(f.perimeterRadiusM) || 100} accent={f.primaryColor}
              onMove={(lat, lng) => setF({ ...f, perimeterLat: String(lat), perimeterLng: String(lng) })}
            />
            <p className="text-xs text-stone-400 mt-1.5">Drag the pin to move the centre. Map © OpenStreetMap contributors © CARTO.</p>
          </div>
        ) : null}
        <p className="text-xs text-stone-400 mt-1">Only ever a flag on an order for staff to check — it never blocks a guest.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Bill splitting</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={splitAllowed} onCheckedChange={setSplitAllowed} aria-label="Allow guests to split the bill" /> Allow guests to split the bill</label>
        <p className="text-xs text-stone-400 mt-1">Card payments cost 2.9% + 30¢ each. Splitting a $120 bill four ways costs about 90¢ more in fixed fees than one payment; eight ways, about $2.10 more. Turn this off to keep one payment per table.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-base mb-3">Delivery (website orders)</h2>
        <p className="text-xs text-stone-400 mb-2">Courier quotes are simulated in this phase — no live DoorDash, Uber or Skip account is connected.</p>
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.driveOn} onCheckedChange={(v) => setD({ ...d, driveOn: v })} aria-label="DoorDash Drive on or off" /><span>DoorDash Drive — flat fee $</span><input value={d.driveFee} onChange={(e) => setD({ ...d, driveFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 min-h-11 w-20 text-base" /><span>per delivery</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.uberOn} onCheckedChange={(v) => setD({ ...d, uberOn: v })} aria-label="Uber Direct on or off" /><span>Uber Direct — priced by distance</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.skipOn} onCheckedChange={(v) => setD({ ...d, skipOn: v })} aria-label="SkipGo on or off" /><span>SkipGo — flat fee $</span><input value={d.skipFee} onChange={(e) => setD({ ...d, skipFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 min-h-11 w-20 text-base" /><span>per delivery</span></div>
          <div className="grid grid-cols-3 gap-2 mt-1">
            <label>Choose courier by
              <Select value={d.routingMode} onValueChange={(v) => setD({ ...d, routingMode: v })}>
                <SelectTrigger aria-label="Choose courier by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cheapest">Lowest fee</SelectItem><SelectItem value="fastest">Fastest</SelectItem><SelectItem value="preferred">Preferred provider</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Delivery fee
              <Select value={d.feeMode} onValueChange={(v) => setD({ ...d, feeMode: v })}>
                <SelectTrigger aria-label="How the delivery fee is charged"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="pass">Guest pays the courier cost</SelectItem>
                  <SelectItem value="flat">Guest pays one flat fee</SelectItem>
                  <SelectItem value="absorb">Free delivery — we pay</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Radius (km)<input value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} className={inp} /></label>
          </div>
          {d.feeMode === "flat" && (
            <div className="flex flex-wrap items-center gap-2">
              <span>Guest pays a flat $</span>
              <input value={d.flatFee} onChange={(e) => setD({ ...d, flatFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 min-h-11 w-20 text-base" aria-label="Flat delivery fee in dollars" />
              <span>per delivery — we cover anything above it, and keep the difference when the courier costs less.</span>
            </div>
          )}
          {d.feeMode === "absorb" && <p className="text-xs text-stone-400">Guests see free delivery; the full courier cost lands on us. It&rsquo;s tracked per order in the daily report.</p>}
          {d.feeMode !== "absorb" && (
            <div className="flex flex-wrap items-center gap-2">
              <span>Free delivery on orders over $</span>
              <input value={d.freeOver} onChange={(e) => setD({ ...d, freeOver: e.target.value })} placeholder="off" className="border border-stone-300 rounded-lg px-2 min-h-11 w-20 text-base" aria-label="Free delivery over this subtotal, blank for off" />
              <span className="text-stone-400 text-xs">Leave blank to turn this off.</span>
            </div>
          )}
          <p className="text-xs text-stone-400">Guests only ever see one delivery fee — the courier is chosen automatically and its name never appears in checkout. Staff see the chosen courier on the order for handoff.</p>
          {parseFloat(f.perimeterLat) && parseFloat(f.perimeterLng) ? (
            <div className="mt-1">
              <RadiusMap
                lat={parseFloat(f.perimeterLat)} lng={parseFloat(f.perimeterLng)}
                radiusM={(Number(d.radiusKm) || 8) * 1000} accent={f.primaryColor} height={220}
              />
              <p className="text-xs text-stone-400 mt-1.5">Your delivery area — addresses outside this circle are offered pickup instead. Map © OpenStreetMap contributors © CARTO.</p>
            </div>
          ) : null}
        </div>
      </section>
      <button onClick={save} className={`${btnDark} min-h-12 px-6 justify-self-start xl:col-span-2`}>Save settings</button>
    </div>
  );
}
