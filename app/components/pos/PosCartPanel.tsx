"use client";
import { Minus, Plus } from "lucide-react";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { money } from "@/components/shared/format";
import { cardCls } from "@/components/shared/primitives";
import type { FloorEntry, MenuItem } from "@/lib/client/types";
import type { PosCartLine } from "@/components/pos/PosMenuGrid";

export function PosCartPanel({ cart, flat, floor, tableId, total, lastOrder, onTable, onCart, onPlace, onPayLast, payAmount, onPayAmount, tipCents, onTip }: {
  cart: PosCartLine[]; flat: MenuItem[]; floor: FloorEntry[]; tableId: string; total: number;
  lastOrder: { id: number; totalCents: number } | null;
  onTable: (v: string) => void; onCart: (c: PosCartLine[]) => void;
  onPlace: () => void; onPayLast: (method: string, amountCents?: number) => void;
  payAmount: string; onPayAmount: (v: string) => void; tipCents: number; onTip: (v: number) => void;
}) {
  return (
    <aside className={`${cardCls} p-5 lg:sticky lg:top-[68px] text-sm`}>
      <h2 className="font-display text-[15px] mb-3">Current order</h2>
      <div className="mb-3"><span className="block text-sm font-medium text-stone-700 mb-1.5">For</span>
        <Select value={tableId || "counter"} onValueChange={(v) => onTable(v === "counter" ? "" : v)}>
          <SelectTrigger aria-label="Order destination">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="counter">Counter / takeaway</SelectItem>
            {floor.filter((f) => f.sessionId).map((f) => <SelectItem key={f.primaryTableId} value={String(f.primaryTableId)}>{f.label} (session open)</SelectItem>)}
          </SelectContent>
        </Select>
      </div>
      {cart.length === 0 && <p className="text-stone-500 py-2">Tap items to build the order.</p>}
      <div className="grid gap-2.5">
        {cart.map((l) => {
          const item = flat.find((i) => i.id === l.itemId);
          return <div key={l.itemId} className="flex justify-between items-center gap-2">
            <span className="flex-1 min-w-0 truncate">{item?.name}</span>
            <span className="flex items-center gap-1.5 shrink-0">
              <button onClick={() => onCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: Math.max(0, x.qty - 1) } : x).filter((x) => x.qty > 0))} className="w-9 h-9 flex items-center justify-center border border-stone-300 rounded-lg transition active:bg-stone-100" aria-label="One less"><Minus className="w-4 h-4" /></button>
              <span className="w-6 text-center font-medium tabular-nums">{l.qty}</span>
              <button onClick={() => onCart(cart.map((x) => x.itemId === l.itemId ? { ...x, qty: x.qty + 1 } : x))} className="w-9 h-9 flex items-center justify-center border border-stone-300 rounded-lg transition active:bg-stone-100" aria-label="One more"><Plus className="w-4 h-4" /></button>
              <span className="w-16 text-right tabular-nums font-medium">{money((item?.priceCents ?? 0) * l.qty)}</span>
            </span>
          </div>;
        })}
      </div>
      <div className="flex justify-between items-baseline font-semibold border-t border-stone-100 mt-3 pt-3"><span>Items total <span className="block text-xs font-normal text-stone-400">Tax is added on the bill</span></span><span className="text-base tabular-nums">{money(total)}</span></div>
      <button disabled={!cart.length} onClick={onPlace} className="w-full mt-3 min-h-12 rounded-xl bg-stone-900 text-white font-semibold transition duration-150 hover:bg-stone-800 active:bg-stone-700 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100">Send to kitchen</button>
      {lastOrder && (
        <div className="mt-4 border-t border-stone-100 pt-4 grid gap-2 animate-rise">
          <div className="flex justify-between"><span>Order #{lastOrder.id}</span><span className="font-semibold tabular-nums">{money(lastOrder.totalCents)}</span></div>
          <label className="grid gap-1 text-xs text-stone-600">Payment amount (leave blank for full balance)
            <input inputMode="numeric" value={payAmount} onChange={(e) => onPayAmount(e.target.value)} placeholder={String(lastOrder.totalCents)} className="min-h-10 rounded-lg border border-stone-300 px-3" />
          </label>
          <div className="flex gap-2 items-center text-xs text-stone-600"><span>Tip</span>{[0, 10, 15, 20].map((pct) => <button key={pct} onClick={() => onTip(Math.round(lastOrder.totalCents * pct / 100))} className="border border-stone-300 rounded-lg px-2.5 py-2">{pct}%</button>)}</div>
          <button onClick={() => onPayLast("card", payAmount ? Number(payAmount) : undefined)} className="w-full min-h-11 border border-stone-300 rounded-xl font-medium transition duration-150 hover:border-stone-400 active:scale-[0.98]">Take card (simulated)</button>
          <button onClick={() => onPayLast("cash", payAmount ? Number(payAmount) : undefined)} className="w-full min-h-11 border border-stone-300 rounded-xl font-medium transition duration-150 hover:border-stone-400 active:scale-[0.98]">Take cash</button>
        </div>
      )}
    </aside>
  );
}
