"use client";
import { useCallback, useEffect, useState } from "react";
import { money, usePoll, PinLogin, OfflineBanner, staffPost, elapsed } from "@/app/_ui";

interface FloorEntry {
  primaryTableId: number; label: string; section: string; status: string;
  members: { id: number; label: string; seats: number; needsClearing: number }[];
  sessionId: number | null; sessionStatus: string | null; pendingCount: number; openCallCount: number;
  dueCents: number; needsClearing: boolean; openedAt: number | null;
  shares: { id: number; label: string; amountCents: number; status: string }[];
}
interface PendingOrder { id: number; guestName: string; deviceId: string | null; tableLabel: string; kind: string; sessionId: number | null; subtotalCents: number; taxCents: number; flags: string[]; createdAt: number; items: { id: number; nameSnapshot: string; qty: number; instructions: string; allergenNote: string; modifiers: { name: string }[] }[] }
interface StaffState {
  staff: { name: string; role: string }; floor: FloorEntry[]; pendingOrders: PendingOrder[];
  calls: { id: number; tableLabel: string; reason: string; status: string; createdAt: number }[];
  pendingCash: { id: number; sessionId: number | null; amountCents: number; createdAt: number }[];
}

const STATUS_TEXT: Record<string, string> = {
  empty: "Empty", ordering: "Ordering", waiting_approval: "Order waiting", open_balance: "Bill open", help: "Calling staff", paid: "Paid",
};

export default function StaffPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<StaffState | null>(null);
  const [selected, setSelected] = useState<FloorEntry | null>(null);
  const [combineSel, setCombineSel] = useState<number[]>([]);
  const [msg, setMsg] = useState("");
  const [rewardCode, setRewardCode] = useState("");
  const [moveTarget, setMoveTarget] = useState("");
  const [moveMsg, setMoveMsg] = useState("");

  const load = useCallback(async () => {
    const res = await fetch("/api/staff");
    if (res.status === 401) { setStaff(null); return; }
    const data = await res.json().catch(() => null);
    if (data) { setState(data); setStaff(data.staff); }
  }, []);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 4000);

  useEffect(() => {
    if (selected && state) {
      const fresh = state.floor.find((f) => f.primaryTableId === selected.primaryTableId);
      if (fresh) setSelected(fresh);
    }
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!staff) return <PinLogin title="Staff tablet" onDone={(s) => { setStaff(s); load(); }} />;
  if (!state) return <main className="p-6 text-stone-500">Loading…</main>;

  const act = async (body: Record<string, unknown>, label: string) => {
    const { ok, data, queued } = await staffPost(body, label);
    if (queued) setMsg("You are offline — that change is queued and will sync.");
    else if (!ok) setMsg((data as { error?: string }).error ?? "That did not work");
    else setMsg("");
    load();
    return { ok, data };
  };

  const sections = [...new Set(state.floor.map((f) => f.section))];

  return (
    <main className="min-h-screen bg-stone-50">
      <OfflineBanner />
      <header className="bg-white border-b border-stone-200 px-4 py-3 flex items-center gap-3">
        <h1 className="font-display text-xl">Floor</h1>
        <span className="text-sm text-stone-500">{staff.name} · {staff.role}</span>
        <span className="ml-auto flex gap-2 text-sm">
          <a href="/pos" className="px-3 py-1.5 border border-stone-300 rounded-lg bg-white">POS</a>
          <a href="/kitchen" className="px-3 py-1.5 border border-stone-300 rounded-lg bg-white">Kitchen</a>
          <button onClick={async () => { await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); setStaff(null); }} className="px-3 py-1.5 border border-stone-300 rounded-lg bg-white">Sign out</button>
        </span>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-lg px-3 py-2">{msg}</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-4 p-4 items-start">
        <div>
          {state.calls.length > 0 && (
            <section className="mb-4 bg-white border border-stone-200 rounded-xl p-3">
              <h2 className="font-medium mb-2">Waiter calls</h2>
              <div className="grid gap-2">
                {state.calls.map((c) => (
                  <div key={c.id} className="flex items-center gap-2 text-sm border border-stone-100 rounded-lg px-3 py-2">
                    <span className="font-medium">{c.tableLabel}</span><span>{c.reason}</span>
                    <span className="text-stone-400">{elapsed(c.createdAt)} ago</span>
                    <span className="ml-auto flex gap-1.5">
                      {c.status === "open" && <button onClick={() => act({ action: "callAck", callId: c.id }, "Acknowledge call")} className="px-2.5 py-1 bg-stone-900 text-white rounded-md">On my way</button>}
                      <button onClick={() => act({ action: "callClear", callId: c.id }, "Clear call")} className="px-2.5 py-1 border border-stone-300 rounded-md">Clear</button>
                    </span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {state.pendingOrders.length > 0 && (
            <section className="mb-4 bg-white border border-stone-200 rounded-xl p-3">
              <h2 className="font-medium mb-2">Orders waiting for approval</h2>
              <div className="grid gap-2">
                {state.pendingOrders.map((o) => (
                  <div key={o.id} className={`border rounded-lg px-3 py-2 text-sm ${o.flags.length ? "border-amber-300 bg-amber-50/50" : "border-stone-200"}`}>
                    <div className="flex gap-2 items-baseline">
                      <span className="font-medium">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : "Pickup")}</span>
                      <span>{o.guestName}</span><span className="text-stone-400">{elapsed(o.createdAt)} ago</span>
                      <span className="ml-auto font-medium">{money(o.subtotalCents + o.taxCents)}</span>
                    </div>
                    <ul className="text-stone-600 mt-1">
                      {o.items.map((i) => (
                        <li key={i.id}>{i.qty} × {i.nameSnapshot}{i.modifiers.length ? ` (${i.modifiers.map((m) => m.name).join(", ")})` : ""}
                          {i.instructions && <span className="text-stone-500"> — “{i.instructions}”</span>}
                          {i.allergenNote && <span className="text-red-700 font-medium"> — Allergy: {i.allergenNote}</span>}
                        </li>
                      ))}
                    </ul>
                    {o.flags.map((f) => <p key={f} className="text-amber-800 text-xs mt-1">Check: {f}</p>)}
                    <div className="flex gap-1.5 mt-2">
                      <button onClick={() => act({ action: "approveOrder", orderId: o.id }, "Approve order")} className="px-3 py-1.5 bg-emerald-700 text-white rounded-md">Approve</button>
                      <button onClick={() => act({ action: "rejectOrder", orderId: o.id }, "Reject order")} className="px-3 py-1.5 border border-stone-300 rounded-md">Reject</button>
                      {o.deviceId && o.sessionId && <button onClick={() => act({ action: "blockDevice", sessionId: o.sessionId, deviceId: o.deviceId }, "Block phone")} className="px-3 py-1.5 border border-stone-300 rounded-md text-stone-500">Block this phone</button>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {combineSel.length >= 2 && (
            <div className="mb-3 flex items-center gap-2 text-sm bg-white border border-stone-200 rounded-xl px-3 py-2">
              <span>{combineSel.length} tables selected</span>
              <button onClick={async () => { await act({ action: "combine", tableIds: combineSel }, "Combine tables"); setCombineSel([]); }} className="px-3 py-1.5 bg-stone-900 text-white rounded-md">Combine into one bill</button>
              <button onClick={() => setCombineSel([])} className="px-3 py-1.5 border border-stone-300 rounded-md">Clear selection</button>
            </div>
          )}

          {sections.map((sec) => (
            <section key={sec} className="mb-4">
              <h2 className="text-sm font-medium text-stone-500 mb-2">{sec}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {state.floor.filter((f) => f.section === sec).map((f) => {
                  const inCombine = combineSel.includes(f.primaryTableId);
                  return (
                    <div key={f.primaryTableId}
                      className={`bg-white border rounded-xl p-3 text-left shadow-sm ${selected?.primaryTableId === f.primaryTableId ? "border-stone-900" : "border-stone-200"} ${f.members.length > 1 ? "ring-1 ring-stone-300" : ""}`}>
                      <button onClick={() => setSelected(f)} className="w-full text-left">
                        <div className="flex justify-between items-baseline">
                          <span className="font-display text-lg">{f.label}</span>
                          <span className="text-xs text-stone-400">{f.members.reduce((a, m) => a + m.seats, 0)} seats</span>
                        </div>
                        <div className="text-sm text-stone-500 mt-0.5">{f.needsClearing ? "Needs clearing" : STATUS_TEXT[f.status] ?? f.status}</div>
                        {f.dueCents > 0 && <div className="text-sm mt-0.5">Bill open · {money(f.dueCents)}</div>}
                        {f.pendingCount > 0 && <div className="text-sm text-amber-700 mt-0.5">{f.pendingCount} order{f.pendingCount > 1 ? "s" : ""} waiting</div>}
                        {f.openCallCount > 0 && <div className="text-sm text-red-700 mt-0.5">Calling staff</div>}
                      </button>
                      <label className="flex items-center gap-1.5 mt-2 text-xs text-stone-500">
                        <input type="checkbox" checked={inCombine} onChange={(e) => setCombineSel(e.target.checked ? [...combineSel, f.primaryTableId] : combineSel.filter((x) => x !== f.primaryTableId))} />
                        Select to combine
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <section className="bg-white border border-stone-200 rounded-xl p-3 text-sm">
            <h2 className="font-medium mb-1">Redeem a reward code</h2>
            <div className="flex gap-2">
              <input value={rewardCode} onChange={(e) => setRewardCode(e.target.value)} placeholder="EO-XXXXX" className="border border-stone-300 rounded-lg px-3 py-2 flex-1" />
              <button onClick={async () => { const { ok, data } = await act({ action: "redeemReward", code: rewardCode, sessionId: selected?.sessionId ?? undefined }, "Redeem reward"); if (ok) setMsg(`Reward applied: ${(data as { offerText?: string }).offerText ?? "done"}`); }} className="px-3 py-2 bg-stone-900 text-white rounded-lg">Redeem</button>
            </div>
          </section>
        </div>

        <aside className="bg-white border border-stone-200 rounded-xl p-4 lg:sticky lg:top-4">
          {!selected && <p className="text-sm text-stone-500">Select a table to open its session, move it, or close it out.</p>}
          {selected && (
            <div className="text-sm grid gap-3">
              <div>
                <div className="font-display text-xl">{selected.label}</div>
                <div className="text-stone-500">{selected.members.length > 1 ? `Combined tables ${selected.members.map((m) => m.label).join(" + ")} · one session, one bill` : `${selected.section} · ${selected.members[0]?.seats ?? 0} seats`}</div>
              </div>
              {!selected.sessionId && (
                <button onClick={() => act({ action: "openSession", tableId: selected.primaryTableId }, "Open session")} className="w-full py-2.5 bg-stone-900 text-white rounded-lg font-medium">Open session</button>
              )}
              {selected.needsClearing && (
                <button onClick={async () => { for (const m of selected.members) await act({ action: "clearTable", tableId: m.id }, "Clear table"); }} className="w-full py-2 border border-stone-300 rounded-lg">Mark cleared</button>
              )}
              {selected.sessionId && (
                <>
                  <div className="flex justify-between"><span>Bill due</span><span className="font-medium">{money(selected.dueCents)}</span></div>
                  {selected.shares.filter((s) => s.status === "open").map((s) => (
                    <div key={s.id} className="flex items-center justify-between border border-stone-100 rounded-lg px-2.5 py-1.5">
                      <span>Share · {s.label} — {money(s.amountCents)}</span>
                      <button onClick={async () => { const pin = window.prompt("Manager PIN to write off this share"); if (pin) await act({ action: "writeOffShare", shareId: s.id, managerPin: pin }, "Write off share"); }} className="text-stone-500 underline">Write off</button>
                    </div>
                  ))}
                  {state.pendingCash.filter((p) => p.sessionId === selected.sessionId).map((p) => (
                    <div key={p.id} className="flex items-center justify-between border border-amber-200 bg-amber-50 rounded-lg px-2.5 py-1.5">
                      <span>Cash to confirm — {money(p.amountCents)}</span>
                      <button onClick={() => act({ action: "confirmCash", paymentId: p.id }, "Confirm cash")} className="px-2.5 py-1 bg-stone-900 text-white rounded-md">Confirm received</button>
                    </div>
                  ))}
                  <div>
                    <div className="font-medium mb-1">Move this party</div>
                    <div className="flex gap-2">
                      <select value={moveTarget} onChange={(e) => setMoveTarget(e.target.value)} className="border border-stone-300 rounded-lg px-2 py-2 flex-1">
                        <option value="">Choose a table…</option>
                        {state.floor.filter((f) => f.primaryTableId !== selected.primaryTableId).map((f) => (
                          <option key={f.primaryTableId} value={f.primaryTableId}>{f.label}{f.sessionId ? " (occupied)" : ""}</option>
                        ))}
                      </select>
                      <button onClick={async () => {
                        if (!moveTarget || !selected.sessionId) return;
                        const target = state.floor.find((f) => f.primaryTableId === Number(moveTarget));
                        if (target?.sessionId) { setMoveMsg("That table is occupied — merge the two bills into one, or swap the parties."); return; }
                        setMoveMsg("");
                        await act({ action: "moveSession", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Move session");
                      }} className="px-3 py-2 border border-stone-300 rounded-lg">Move</button>
                    </div>
                    {moveMsg && <div className="mt-2 grid gap-1.5">
                      <p className="text-stone-500">{moveMsg}</p>
                      <div className="flex gap-2">
                        <button onClick={async () => { await act({ action: "combine", tableIds: [selected.primaryTableId, Number(moveTarget)] }, "Merge tables"); setMoveMsg(""); }} className="px-3 py-1.5 border border-stone-300 rounded-md">Merge bills</button>
                        <button onClick={async () => { await act({ action: "swapSessions", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Swap sessions"); setMoveMsg(""); }} className="px-3 py-1.5 border border-stone-300 rounded-md">Swap parties</button>
                      </div>
                    </div>}
                  </div>
                  {selected.members.length > 1 && (
                    <div>
                      <div className="font-medium mb-1">Combined tables</div>
                      <div className="flex flex-wrap gap-1.5">
                        {selected.members.slice(1).map((m) => (
                          <button key={m.id} onClick={() => act({ action: "separate", tableId: m.id }, "Separate table")} className="px-2.5 py-1.5 border border-stone-300 rounded-md">Separate Table {m.label}</button>
                        ))}
                      </div>
                      <p className="text-xs text-stone-400 mt-1">Orders stay with {selected.label} when a table separates.</p>
                    </div>
                  )}
                  <label className="flex gap-2 items-start text-stone-600">
                    <input type="checkbox" id="keepCombined" className="mt-0.5" />
                    <span>Keep tables combined for the next party</span>
                  </label>
                  <button onClick={async () => { const keep = (document.getElementById("keepCombined") as HTMLInputElement)?.checked; await act({ action: "closeSession", sessionId: selected.sessionId, keepCombined: Boolean(keep) }, "Close session"); }} className="w-full py-2.5 border border-stone-900 rounded-lg font-medium">Close session</button>
                </>
              )}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
