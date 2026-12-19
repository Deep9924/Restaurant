"use client";
import { money } from "@/components/shared/format";
import { cardCls, sectionTitleCls } from "@/components/shared/primitives";
import type { OwnerState } from "@/lib/client/types";

export function DashboardTab({ state }: { state: OwnerState }) {
  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[["Sales today", money(state.report.salesCents)], ["Orders today", String(state.report.ordersToday)], ["Tips today", money(state.report.tipsCents)], ["Rewards issued", String(state.report.rewardsIssued)]].map(([k, v]) => (
          <div key={k} className={`${cardCls} p-4`}><div className={sectionTitleCls}>{k}</div><div className="text-[28px] leading-tight font-semibold mt-1.5 tabular-nums">{v}</div></div>
        ))}
      </div>
      <div className="grid gap-4 xl:grid-cols-2 items-start">
      <div className="grid gap-4">
      <div className={`${cardCls} p-5 text-sm`}>
        <h2 className={`${sectionTitleCls} mb-2`}>Orders by type today</h2>
        {Object.entries(state.report.byKind).length === 0 && <p className="text-stone-500">No orders yet today.</p>}
        <div className="divide-y divide-stone-100">
          {Object.entries(state.report.byKind).map(([k, v]) => <div key={k} className="flex justify-between py-2"><span className="capitalize">{k.replace("web-", "Website ")}</span><span className="font-medium tabular-nums">{v}</span></div>)}
        </div>
      </div>
      {state.report.delivery && state.report.delivery.orders > 0 && (
        <div className={`${cardCls} p-5 text-sm`}>
          <h2 className={`${sectionTitleCls} mb-2`}>Delivery costs today</h2>
          <div className="divide-y divide-stone-100">
            <div className="flex justify-between py-2"><span>Deliveries</span><span className="font-medium tabular-nums">{state.report.delivery.orders}</span></div>
            <div className="flex justify-between py-2"><span>What couriers cost us</span><span className="font-medium tabular-nums">{money(state.report.delivery.courierCostCents)}</span></div>
            <div className="flex justify-between py-2"><span>Charged to guests</span><span className="font-medium tabular-nums">{money(state.report.delivery.chargedCents)}</span></div>
            <div className="flex justify-between py-2"><span>{state.report.delivery.absorbedCents >= 0 ? "Absorbed by the restaurant" : "Kept from flat fees"}</span><span className="font-medium tabular-nums">{money(Math.abs(state.report.delivery.absorbedCents))}</span></div>
          </div>
        </div>
      )}
      </div>
      <div className={`${cardCls} p-5 text-sm`}>
        <h2 className={`${sectionTitleCls} mb-2`}>Recent activity</h2>
        {state.audit.length === 0 && <p className="text-stone-500">Nothing yet.</p>}
        <div className="divide-y divide-stone-100">
          {state.audit.map((a) => <div key={a.id} className="flex gap-2 py-2 text-stone-600"><span className="font-medium text-stone-800 shrink-0">{a.actor}</span><span className="shrink-0">{a.action}</span><span className="text-stone-400 truncate min-w-0 flex-1">{a.detail}</span></div>)}
        </div>
      </div>
      </div>
    </div>
  );
}
