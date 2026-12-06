"use client";
import { elapsed } from "@/components/shared/format";
import { btnSmDark, btnSmOutline, cardCls, sectionTitleCls } from "@/components/shared/primitives";
import { IconBell } from "@/components/shared/icons";
import type { StaffState } from "@/lib/client/types";
import type { StaffActFn } from "@/components/staff/types";

export function WaiterCalls({ calls, act }: { calls: StaffState["calls"]; act: StaffActFn }) {
  if (calls.length === 0) return null;
  return (
    <section className={`mb-4 ${cardCls} p-4`}>
      <h2 className={`${sectionTitleCls} mb-3 flex items-center gap-2`}><IconBell className="w-4 h-4 text-red-600" />Waiter calls</h2>
      <div className="grid gap-2">
        {calls.map((c) => (
          <div key={c.id} className="flex items-center gap-2.5 text-sm bg-red-50/70 border border-red-100 border-l-4 border-l-red-500 rounded-xl px-3.5 py-2.5">
            <span className="font-semibold">{c.tableLabel}</span><span>{c.reason}</span>
            <span className="text-stone-400 tabular-nums">{elapsed(c.createdAt)} ago</span>
            <span className="ml-auto flex gap-1.5">
              {c.status === "open" && <button onClick={() => act({ action: "callAck", callId: c.id }, "Acknowledge call")} className={btnSmDark}>On my way</button>}
              <button onClick={() => act({ action: "callClear", callId: c.id }, "Clear call")} className={btnSmOutline}>Clear</button>
            </span>
          </div>
        ))}
      </div>
    </section>
  );
}
