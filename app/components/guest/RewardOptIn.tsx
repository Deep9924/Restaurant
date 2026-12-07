"use client";
import { useState } from "react";
import { inputCls } from "@/components/shared/primitives";
import type { GuestPostFn } from "@/components/guest/BillPanel";

export function RewardOptIn({ post, reward, setReward }: { post: GuestPostFn; reward: { code: string; points: number } | null; setReward: (r: { code: string; points: number }) => void }) {
  const [form, setForm] = useState({ firstName: "", contact: "", bm: "", bd: "" });
  const [consent, setConsent] = useState(false);
  const [msg, setMsg] = useState("");
  if (reward) return <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 text-sm">
    <div className="text-stone-600">Your free appetizer code</div>
    <div className="font-mono font-bold tracking-[0.15em] text-xl mt-0.5">{reward.code}</div>
    <div className="text-stone-600 mt-1">Show it on your next visit within 14 days. You also earned {reward.points} points.</div>
  </div>;
  const submit = async () => {
    if (!consent) { setMsg("Please tick the consent box so we can send the reward."); return; }
    const { ok, data } = await post({ action: "optin", firstName: form.firstName, contact: form.contact, birthdayMonth: form.bm || undefined, birthdayDay: form.bd || undefined, consent: true });
    if (!ok) { setMsg((data as { error?: string }).error ?? "Could not save"); return; }
    const d = data as unknown as { rewardCode: string; pointsEarned: number };
    setReward({ code: d.rewardCode, points: d.pointsEarned });
  };
  return (
    <div>
      <div className="font-semibold text-[15px]">Get a free appetizer on your next visit</div>
      <p className="text-xs text-stone-500 mt-1">Optional. Ordering never requires this — it is only for the reward.</p>
      <div className="grid gap-2.5 mt-3">
        <input value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} placeholder="First name" aria-label="First name" autoComplete="given-name" className={inputCls} />
        <input value={form.contact} onChange={(e) => setForm({ ...form, contact: e.target.value })} placeholder="Phone or email" aria-label="Phone or email" className={inputCls} />
        <div className="flex gap-2.5">
          <input value={form.bm} onChange={(e) => setForm({ ...form, bm: e.target.value })} placeholder="Birthday month" aria-label="Birthday month" inputMode="numeric" className={inputCls} />
          <input value={form.bd} onChange={(e) => setForm({ ...form, bd: e.target.value })} placeholder="Day" aria-label="Birthday day" inputMode="numeric" className={inputCls} />
        </div>
        <label className="flex gap-2.5 text-[13px] leading-relaxed text-stone-600 items-start py-1">
          <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-stone-900" />
          <span>Yes, Ember &amp; Oak may send me this reward and occasional offers at the contact above. I can unsubscribe at any time.</span>
        </label>
        {msg && <p className="text-xs text-red-700">{msg}</p>}
        <button onClick={submit} className="min-h-12 rounded-xl bg-stone-900 text-white text-sm font-semibold transition duration-150 active:scale-[0.98]">Claim my reward</button>
      </div>
    </div>
  );
}
