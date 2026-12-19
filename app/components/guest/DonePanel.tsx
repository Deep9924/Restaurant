"use client";
import { Check } from "lucide-react";
import { cardCls } from "@/components/shared/primitives";
import { RewardOptIn } from "@/components/guest/RewardOptIn";
import type { GuestPostFn } from "@/components/guest/BillPanel";
import type { GuestState } from "@/lib/client/types";

export function DonePanel({ restaurant: r, post, reward, setReward }: {
  restaurant: GuestState["restaurant"]; post: GuestPostFn;
  reward: { code: string; points: number } | null; setReward: (r: { code: string; points: number }) => void;
}) {
  const brand = r.primaryColor;
  return (
    <section className="px-4 lg:px-6 mt-5 lg:max-w-2xl lg:mx-auto w-full">
      <div className={`${cardCls} p-6 text-center`}>
        <div className="mx-auto w-14 h-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center mb-3"><Check className="w-7 h-7" /></div>
        <h2 className="font-display text-xl mb-1">Thank you</h2>
        <p className="text-sm text-stone-500">Your bill is settled. A copy of your receipt can be emailed from the pay screen.</p>
        {r.reviewUrl && <a href={r.reviewUrl} target="_blank" rel="noreferrer" className="btn-brand inline-flex items-center justify-center min-h-11 px-5 mt-4 rounded-xl text-white text-sm font-medium transition duration-150 active:scale-[0.98]" style={{ background: brand }}>Leave a review</a>}
      </div>
      <div className={`${cardCls} p-5 mt-4 text-left`}>
        <RewardOptIn post={post} reward={reward} setReward={setReward} />
      </div>
    </section>
  );
}
