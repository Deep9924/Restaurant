"use client";
import { useState } from "react";
import { btnSmDark, cardCls, inputCls, sectionTitleCls } from "@/components/shared/primitives";
import type { StaffActFn } from "@/components/staff/types";

export function RewardRedeem({ act, sessionId, onMessage }: {
  act: StaffActFn; sessionId: number | null | undefined; onMessage: (m: string) => void;
}) {
  const [rewardCode, setRewardCode] = useState("");
  return (
    <section className={`${cardCls} p-4 text-sm`}>
      <h2 className={`${sectionTitleCls} mb-2.5`}>Redeem a reward code</h2>
      <div className="flex gap-2">
        <input value={rewardCode} onChange={(e) => setRewardCode(e.target.value)} placeholder="EO-XXXXX" aria-label="Reward code" className={`${inputCls} flex-1 font-mono tracking-wider`} />
        <button onClick={async () => { const { ok, data } = await act({ action: "redeemReward", code: rewardCode, sessionId: sessionId ?? undefined }, "Redeem reward"); if (ok) onMessage(`Reward applied: ${(data as { offerText?: string }).offerText ?? "done"}`); }} className={btnSmDark}>Redeem</button>
      </div>
    </section>
  );
}
