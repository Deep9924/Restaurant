"use client";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { dollarsToCents } from "@/components/shared/format";
import { btnDark, cardCls, inputCls } from "@/components/shared/primitives";
import { notifySuccess } from "@/components/shared/notify";
import type { OwnerState } from "@/lib/client/types";
import type { OwnerActFn } from "@/components/owner/types";

export function SettingsTab({ state, act, setMsg }: { state: OwnerState; act: OwnerActFn; setMsg: (m: string) => void }) {
  const r = state.restaurant;
  const [f, setF] = useState({
    name: r.name, tagline: r.tagline, address: r.address, primaryColor: r.primaryColor, accentColor: r.accentColor,
    coverUrl: r.coverUrl, reviewUrl: r.reviewUrl, gstBps: String(r.gstBps), pstBps: String(r.pstBps), liquorBps: String(r.liquorBps),
    perimeterLat: r.perimeterLat, perimeterLng: r.perimeterLng, perimeterRadiusM: String(r.perimeterRadiusM),
  });
  const [d, setD] = useState({
    driveOn: r.delivery.providers?.drive?.on ?? true, driveFee: String((r.delivery.providers?.drive?.feeCents ?? 850) / 100),
    uberOn: r.delivery.providers?.uber?.on ?? true, skipOn: r.delivery.providers?.skip?.on ?? true, skipFee: String((r.delivery.providers?.skip?.feeCents ?? 795) / 100),
    routingMode: r.delivery.routingMode ?? "cheapest", feePayer: r.delivery.feePayer ?? "guest",
    radiusKm: String(r.delivery.radiusKm ?? 8), prepPaddingMin: String(r.delivery.prepPaddingMin ?? 10),
  });
  const [splitAllowed, setSplitAllowed] = useState(r.split.allowed);
  const save = async () => {
    await act({
      action: "saveSettings", ...f,
      gstBps: Number(f.gstBps), pstBps: Number(f.pstBps), liquorBps: Number(f.liquorBps), perimeterRadiusM: Number(f.perimeterRadiusM),
      delivery: {
        providers: { drive: { on: d.driveOn, feeCents: dollarsToCents(d.driveFee || "8.50") }, uber: { on: d.uberOn }, skip: { on: d.skipOn, feeCents: dollarsToCents(d.skipFee || "7.95") } },
        routingMode: d.routingMode, feePayer: d.feePayer, radiusKm: Number(d.radiusKm), prepPaddingMin: Number(d.prepPaddingMin),
      },
      split: { allowed: splitAllowed },
    });
    setMsg("");
    notifySuccess("Settings saved.", "settings-saved");
  };
  const inp = inputCls;
  return (
    <div className="grid gap-4 max-w-3xl text-sm">
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Business & branding</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Restaurant name" className={inp} />
          <input value={f.tagline} onChange={(e) => setF({ ...f, tagline: e.target.value })} placeholder="Tagline" className={inp} />
          <input value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} placeholder="Address" className={`${inp} sm:col-span-2`} />
          <input value={f.coverUrl} onChange={(e) => setF({ ...f, coverUrl: e.target.value })} placeholder="Cover photo URL" className={`${inp} sm:col-span-2`} />
          <input value={f.reviewUrl} onChange={(e) => setF({ ...f, reviewUrl: e.target.value })} placeholder="Google review link" className={`${inp} sm:col-span-2`} />
          <label>Primary colour<input type="color" value={f.primaryColor} onChange={(e) => setF({ ...f, primaryColor: e.target.value })} className="ml-2 align-middle" /></label>
          <label>Accent colour<input type="color" value={f.accentColor} onChange={(e) => setF({ ...f, accentColor: e.target.value })} className="ml-2 align-middle" /></label>
        </div>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Tax (Saskatchewan defaults)</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>GST (basis points)<input value={f.gstBps} onChange={(e) => setF({ ...f, gstBps: e.target.value })} className={inp} /></label>
          <label>PST (basis points)<input value={f.pstBps} onChange={(e) => setF({ ...f, pstBps: e.target.value })} className={inp} /></label>
          <label>Liquor tax (basis points)<input value={f.liquorBps} onChange={(e) => setF({ ...f, liquorBps: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">500 = 5%. Tips are calculated on the pre-tax subtotal.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Ordering perimeter</h2>
        <div className="grid grid-cols-3 gap-2">
          <label>Centre latitude<input value={f.perimeterLat} onChange={(e) => setF({ ...f, perimeterLat: e.target.value })} className={inp} /></label>
          <label>Centre longitude<input value={f.perimeterLng} onChange={(e) => setF({ ...f, perimeterLng: e.target.value })} className={inp} /></label>
          <label>Radius (metres)<input value={f.perimeterRadiusM} onChange={(e) => setF({ ...f, perimeterRadiusM: e.target.value })} className={inp} /></label>
        </div>
        <p className="text-xs text-stone-400 mt-1">Only ever a flag on an order for staff to check — it never blocks a guest.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Bill splitting</h2>
        <label className="flex gap-2.5 items-center cursor-pointer"><Switch checked={splitAllowed} onCheckedChange={setSplitAllowed} aria-label="Allow guests to split the bill" /> Allow guests to split the bill</label>
        <p className="text-xs text-stone-400 mt-1">Card payments cost 2.9% + 30¢ each. Splitting a $120 bill four ways costs about 90¢ more in fixed fees than one payment; eight ways, about $2.10 more. Turn this off to keep one payment per table.</p>
      </section>
      <section className={`${cardCls} p-5`}>
        <h2 className="font-display text-lg mb-3">Delivery (website orders)</h2>
        <p className="text-xs text-stone-400 mb-2">Courier quotes are simulated in this phase — no live DoorDash, Uber or Skip account is connected.</p>
        <div className="grid gap-2.5">
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.driveOn} onCheckedChange={(v) => setD({ ...d, driveOn: v })} aria-label="DoorDash Drive on or off" /><span>DoorDash Drive — flat fee $</span><input value={d.driveFee} onChange={(e) => setD({ ...d, driveFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 py-1.5 w-20 text-base" /><span>per delivery</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.uberOn} onCheckedChange={(v) => setD({ ...d, uberOn: v })} aria-label="Uber Direct on or off" /><span>Uber Direct — priced by distance</span></div>
          <div className="flex flex-wrap items-center gap-2.5"><Switch checked={d.skipOn} onCheckedChange={(v) => setD({ ...d, skipOn: v })} aria-label="SkipGo on or off" /><span>SkipGo — flat fee $</span><input value={d.skipFee} onChange={(e) => setD({ ...d, skipFee: e.target.value })} className="border border-stone-300 rounded-lg px-2 py-1.5 w-20 text-base" /><span>per delivery</span></div>
          <div className="grid grid-cols-3 gap-2 mt-1">
            <label>Choose courier by
              <Select value={d.routingMode} onValueChange={(v) => setD({ ...d, routingMode: v })}>
                <SelectTrigger aria-label="Choose courier by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="cheapest">Lowest fee</SelectItem><SelectItem value="fastest">Fastest</SelectItem><SelectItem value="preferred">Preferred provider</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Delivery fee paid by
              <Select value={d.feePayer} onValueChange={(v) => setD({ ...d, feePayer: v })}>
                <SelectTrigger aria-label="Delivery fee paid by"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="guest">Guest</SelectItem><SelectItem value="split">Split</SelectItem><SelectItem value="restaurant">Restaurant</SelectItem>
                </SelectContent>
              </Select></label>
            <label>Radius (km)<input value={d.radiusKm} onChange={(e) => setD({ ...d, radiusKm: e.target.value })} className={inp} /></label>
          </div>
        </div>
      </section>
      <button onClick={save} className={`${btnDark} min-h-12 px-6 justify-self-start`}>Save settings</button>
    </div>
  );
}
