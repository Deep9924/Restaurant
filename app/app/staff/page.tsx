"use client";
import { useCallback, useEffect, useState } from "react";
import { money, usePoll, PinLogin, OfflineBanner, staffPost, elapsed, btnSm, btnSmDark, btnSmOutline, btnSmGhost, btnOutline, cardCls, inputCls, sectionTitleCls, IconAlert, IconBell, SkeletonRows, ConfirmDialog, PinConfirmDialog, notifySuccess } from "@/app/_ui";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";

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
const STATUS_DOT: Record<string, string> = {
  empty: "bg-stone-300", ordering: "bg-emerald-500", waiting_approval: "bg-amber-500", open_balance: "bg-stone-900", help: "bg-red-500", paid: "bg-emerald-500",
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
  const [blockTarget, setBlockTarget] = useState<{ sessionId: number; deviceId: string } | null>(null);
  const [writeOffShare, setWriteOffShare] = useState<{ id: number; label: string; amountCents: number } | null>(null);
  const [separateTarget, setSeparateTarget] = useState<{ id: number; label: string } | null>(null);
  const [combineOpen, setCombineOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [keepCombined, setKeepCombined] = useState(false);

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
  if (!state) return <main className="min-h-screen bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={4} /></div></main>;

  const act = async (body: Record<string, unknown>, label: string) => {
    const { ok, data, queued } = await staffPost(body, label);
    if (queued) setMsg("You are offline — that change is queued and will sync.");
    else if (!ok) setMsg((data as { error?: string }).error ?? "That did not work");
    else setMsg("");
    load();
    return { ok, data, queued };
  };

  const sections = [...new Set(state.floor.map((f) => f.section))];

  return (
    <main className="min-h-screen bg-stone-50">
      <OfflineBanner />
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex items-center gap-3">
        <h1 className="font-display text-[22px]">Floor</h1>
        <span className="text-sm text-stone-500">{staff.name} · <span className="capitalize">{staff.role}</span></span>
        <span className="ml-auto flex gap-2">
          <a href="/pos" className={btnSmOutline}>POS</a>
          <a href="/kitchen" className={btnSmOutline}>Kitchen</a>
          <button onClick={async () => { await fetch("/api/auth", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "logout" }) }); setStaff(null); }} className={btnSmOutline}>Sign out</button>
        </span>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}

      <div className="grid lg:grid-cols-[1fr_380px] gap-4 p-4 items-start">
        <div>
          {state.calls.length > 0 && (
            <section className={`mb-4 ${cardCls} p-4`}>
              <h2 className={`${sectionTitleCls} mb-3 flex items-center gap-2`}><IconBell className="w-4 h-4 text-red-600" />Waiter calls</h2>
              <div className="grid gap-2">
                {state.calls.map((c) => (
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
          )}

          {state.pendingOrders.length > 0 && (
            <section className={`mb-4 ${cardCls} p-4`}>
              <h2 className={`${sectionTitleCls} mb-3`}>Orders waiting for approval</h2>
              <div className="grid gap-2.5">
                {state.pendingOrders.map((o) => (
                  <div key={o.id} className={`border rounded-xl px-4 py-3 text-sm ${o.flags.length ? "border-amber-300 bg-amber-50/60" : "border-stone-200 bg-white"}`}>
                    <div className="flex gap-2 items-baseline">
                      <span className="font-display text-lg leading-none">{o.tableLabel || (o.kind === "web-delivery" ? "Delivery" : "Pickup")}</span>
                      <span className="font-medium">{o.guestName}</span><span className="text-stone-400 tabular-nums">{elapsed(o.createdAt)} ago</span>
                      <span className="ml-auto font-semibold tabular-nums">{money(o.subtotalCents + o.taxCents)}</span>
                    </div>
                    <ul className="text-stone-600 mt-2 grid gap-0.5">
                      {o.items.map((i) => (
                        <li key={i.id}>{i.qty} × {i.nameSnapshot}{i.modifiers.length ? ` (${i.modifiers.map((m) => m.name).join(", ")})` : ""}
                          {i.instructions && <span className="text-stone-500"> — “{i.instructions}”</span>}
                          {i.allergenNote && <span className="text-red-700 font-semibold"> — Allergy: {i.allergenNote}</span>}
                        </li>
                      ))}
                    </ul>
                    {o.flags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 mt-2.5">
                        {o.flags.map((f) => <span key={f} className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-900 bg-amber-100 border border-amber-200 rounded-full px-2.5 py-1"><IconAlert className="w-3.5 h-3.5" />{f}</span>)}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 mt-3">
                      <button onClick={async () => { const { ok, queued } = await act({ action: "approveOrder", orderId: o.id }, "Approve order"); if (ok && !queued) notifySuccess("Order approved — sent to the kitchen.", "order-approved"); }} className={`${btnSm} bg-emerald-700 text-white hover:bg-emerald-800 px-4`}>Approve</button>
                      <button onClick={() => act({ action: "rejectOrder", orderId: o.id }, "Reject order")} className={btnSmOutline}>Reject</button>
                      {o.deviceId && o.sessionId && <button onClick={() => setBlockTarget({ sessionId: o.sessionId!, deviceId: o.deviceId! })} className={btnSmGhost}>Block this phone</button>}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {combineSel.length >= 2 && (
            <div className={`mb-4 ${cardCls} flex flex-wrap items-center gap-2 text-sm px-4 py-3 animate-rise`}>
              <span className="font-medium">{combineSel.length} tables selected</span>
              <span className="ml-auto flex gap-2">
                <button onClick={() => setCombineOpen(true)} className={btnSmDark}>Combine into one bill</button>
                <button onClick={() => setCombineSel([])} className={btnSmOutline}>Clear selection</button>
              </span>
            </div>
          )}

          {sections.map((sec) => (
            <section key={sec} className="mb-5">
              <h2 className={`${sectionTitleCls} mb-2.5`}>{sec}</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3">
                {state.floor.filter((f) => f.section === sec).map((f) => {
                  const inCombine = combineSel.includes(f.primaryTableId);
                  const statusKey = f.needsClearing ? "" : f.status;
                  return (
                    <div key={f.primaryTableId}
                      className={`${cardCls} p-3.5 text-left flex flex-col min-h-[124px] transition duration-150 ${selected?.primaryTableId === f.primaryTableId ? "!border-stone-900 ring-1 ring-stone-900" : ""} ${f.members.length > 1 ? "ring-1 ring-stone-300" : ""} ${inCombine ? "bg-[#f3efe9]" : ""}`}>
                      <button onClick={() => setSelected(f)} className="w-full text-left flex-1">
                        <div className="flex justify-between items-baseline gap-2">
                          <span className="font-display text-xl leading-none">{f.label}</span>
                          <span className="text-xs text-stone-400 tabular-nums">{f.members.reduce((a, m) => a + m.seats, 0)} seats</span>
                        </div>
                        <div className="flex items-center gap-1.5 text-sm mt-2">
                          <span className={`w-2 h-2 rounded-full shrink-0 ${f.needsClearing ? "bg-stone-400" : STATUS_DOT[statusKey] ?? "bg-stone-300"}`} />
                          <span className="text-stone-600">{f.needsClearing ? "Needs clearing" : STATUS_TEXT[f.status] ?? f.status}</span>
                        </div>
                        {f.dueCents > 0 && <div className="text-sm mt-1 tabular-nums">Bill open · <span className="font-semibold">{money(f.dueCents)}</span></div>}
                        {f.pendingCount > 0 && <div className="text-sm text-amber-700 font-medium mt-1">{f.pendingCount} order{f.pendingCount > 1 ? "s" : ""} waiting</div>}
                        {f.openCallCount > 0 && <div className="text-sm text-red-700 font-medium mt-1">Calling staff</div>}
                      </button>
                      <label className="flex items-center gap-2 mt-2.5 pt-2.5 border-t border-stone-100 text-xs text-stone-500 cursor-pointer">
                        <input type="checkbox" className="w-4 h-4 accent-stone-900" checked={inCombine} onChange={(e) => setCombineSel(e.target.checked ? [...combineSel, f.primaryTableId] : combineSel.filter((x) => x !== f.primaryTableId))} />
                        Select to combine
                      </label>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}

          <section className={`${cardCls} p-4 text-sm`}>
            <h2 className={`${sectionTitleCls} mb-2.5`}>Redeem a reward code</h2>
            <div className="flex gap-2">
              <input value={rewardCode} onChange={(e) => setRewardCode(e.target.value)} placeholder="EO-XXXXX" className={`${inputCls} flex-1 font-mono tracking-wider`} />
              <button onClick={async () => { const { ok, data } = await act({ action: "redeemReward", code: rewardCode, sessionId: selected?.sessionId ?? undefined }, "Redeem reward"); if (ok) setMsg(`Reward applied: ${(data as { offerText?: string }).offerText ?? "done"}`); }} className={btnSmDark}>Redeem</button>
            </div>
          </section>
        </div>

        <aside className={`${cardCls} p-5 lg:sticky lg:top-[68px]`}>
          {!selected && (
            <div className="text-center py-4">
              <p className="font-display text-lg mb-1">No table selected</p>
              <p className="text-sm text-stone-500">Select a table to open its session, move it, or close it out.</p>
            </div>
          )}
          {selected && (
            <div className="text-sm grid gap-4">
              <div>
                <div className="font-display text-[26px] leading-tight">{selected.label}</div>
                <div className="text-stone-500 mt-0.5">{selected.members.length > 1 ? `Combined tables ${selected.members.map((m) => m.label).join(" + ")} · one session, one bill` : `${selected.section} · ${selected.members[0]?.seats ?? 0} seats`}</div>
              </div>
              {!selected.sessionId && (
                <button onClick={() => act({ action: "openSession", tableId: selected.primaryTableId }, "Open session")} className="w-full min-h-12 rounded-xl bg-stone-900 text-white font-semibold transition duration-150 hover:bg-stone-800 active:scale-[0.98]">Open session</button>
              )}
              {selected.needsClearing && (
                <button onClick={async () => { for (const m of selected.members) await act({ action: "clearTable", tableId: m.id }, "Clear table"); }} className={`${btnOutline} w-full`}>Mark cleared</button>
              )}
              {selected.sessionId && (
                <>
                  <div className="flex justify-between items-baseline border-y border-stone-100 py-3"><span className="text-stone-500">Bill due</span><span className="font-semibold text-xl tabular-nums">{money(selected.dueCents)}</span></div>
                  {selected.shares.filter((s) => s.status === "open").map((s) => (
                    <div key={s.id} className="flex items-center justify-between gap-2 border border-stone-200 rounded-xl px-3 py-2.5">
                      <span>Share · {s.label} — <span className="tabular-nums font-medium">{money(s.amountCents)}</span></span>
                      <button onClick={() => setWriteOffShare({ id: s.id, label: s.label, amountCents: s.amountCents })} className="text-stone-500 underline underline-offset-2 shrink-0">Write off</button>
                    </div>
                  ))}
                  {state.pendingCash.filter((p) => p.sessionId === selected.sessionId).map((p) => (
                    <div key={p.id} className="flex items-center justify-between gap-2 border border-amber-200 bg-amber-50 rounded-xl px-3 py-2.5">
                      <span>Cash to confirm — <span className="tabular-nums font-medium">{money(p.amountCents)}</span></span>
                      <button onClick={() => act({ action: "confirmCash", paymentId: p.id }, "Confirm cash")} className={btnSmDark}>Confirm received</button>
                    </div>
                  ))}
                  <div>
                    <div className={`${sectionTitleCls} mb-2`}>Move this party</div>
                    <div className="flex gap-2">
                      <Select value={moveTarget || undefined} onValueChange={setMoveTarget}>
                        <SelectTrigger className="flex-1" aria-label="Move to table">
                          <SelectValue placeholder="Choose a table…" />
                        </SelectTrigger>
                        <SelectContent>
                          {state.floor.filter((f) => f.primaryTableId !== selected.primaryTableId).map((f) => (
                            <SelectItem key={f.primaryTableId} value={String(f.primaryTableId)}>{f.label}{f.sessionId ? " (occupied)" : ""}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                      <button onClick={async () => {
                        if (!moveTarget || !selected.sessionId) return;
                        const target = state.floor.find((f) => f.primaryTableId === Number(moveTarget));
                        if (target?.sessionId) { setMoveMsg("That table is occupied — merge the two bills into one, or swap the parties."); return; }
                        setMoveMsg("");
                        await act({ action: "moveSession", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Move session");
                      }} className={btnSmOutline}>Move</button>
                    </div>
                    {moveMsg && <div className="mt-2.5 grid gap-2">
                      <p className="text-stone-500">{moveMsg}</p>
                      <div className="flex gap-2">
                        <button onClick={async () => { await act({ action: "combine", tableIds: [selected.primaryTableId, Number(moveTarget)] }, "Merge tables"); setMoveMsg(""); }} className={btnSmOutline}>Merge bills</button>
                        <button onClick={async () => { await act({ action: "swapSessions", sessionId: selected.sessionId, toTableId: Number(moveTarget) }, "Swap sessions"); setMoveMsg(""); }} className={btnSmOutline}>Swap parties</button>
                      </div>
                    </div>}
                  </div>
                  {selected.members.length > 1 && (
                    <div>
                      <div className={`${sectionTitleCls} mb-2`}>Combined tables</div>
                      <div className="flex flex-wrap gap-2">
                        {selected.members.slice(1).map((m) => (
                          <button key={m.id} onClick={() => setSeparateTarget({ id: m.id, label: m.label })} className={btnSmOutline}>Separate Table {m.label}</button>
                        ))}
                      </div>
                      <p className="text-xs text-stone-400 mt-1.5">Orders stay with {selected.label} when a table separates.</p>
                    </div>
                  )}
                  <button onClick={() => { setKeepCombined(false); setCloseOpen(true); }} className="w-full min-h-12 rounded-xl border-2 border-stone-900 font-semibold transition duration-150 hover:bg-stone-900 hover:text-white active:scale-[0.98]">Close session</button>
                </>
              )}
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={blockTarget !== null}
        title="Block this phone?"
        description="This phone will no longer be able to order at this table for the rest of the session. Orders it already placed stay as they are."
        confirmLabel="Block phone"
        danger
        onClose={() => setBlockTarget(null)}
        onConfirm={async () => { if (blockTarget) await act({ action: "blockDevice", sessionId: blockTarget.sessionId, deviceId: blockTarget.deviceId }, "Block phone"); setBlockTarget(null); }}
      />
      <PinConfirmDialog
        open={writeOffShare !== null}
        title="Write off this share?"
        description={writeOffShare ? `${writeOffShare.label} — ${money(writeOffShare.amountCents)} will be written off and the share closed. This is recorded in the activity log.` : undefined}
        confirmLabel="Write off share"
        onClose={() => setWriteOffShare(null)}
        onSubmit={async (pin) => { if (writeOffShare) await act({ action: "writeOffShare", shareId: writeOffShare.id, managerPin: pin }, "Write off share"); setWriteOffShare(null); }}
      />
      <ConfirmDialog
        open={separateTarget !== null}
        title={separateTarget ? `Separate Table ${separateTarget.label}?` : "Separate table?"}
        description={selected ? `Orders stay with ${selected.label}. The separated table goes back to its own tile and will need its own session.` : undefined}
        confirmLabel="Separate table"
        onClose={() => setSeparateTarget(null)}
        onConfirm={async () => { if (separateTarget) await act({ action: "separate", tableId: separateTarget.id }, "Separate table"); setSeparateTarget(null); }}
      />
      <ConfirmDialog
        open={combineOpen}
        title="Combine these tables?"
        description={`${combineSel.length} tables will share one session and one bill. Guests at any of them order into the same bill.`}
        confirmLabel="Combine into one bill"
        onClose={() => setCombineOpen(false)}
        onConfirm={async () => { await act({ action: "combine", tableIds: combineSel }, "Combine tables"); setCombineSel([]); setCombineOpen(false); }}
      />
      <ConfirmDialog
        open={closeOpen && Boolean(selected?.sessionId)}
        title={selected ? `Close the session for ${selected.label}?` : "Close session?"}
        description="The table's guests will see the menu in read-only mode, and the table moves to “needs clearing”. The bill must be fully settled first."
        confirmLabel="Close session"
        onClose={() => setCloseOpen(false)}
        onConfirm={async () => { if (selected?.sessionId) await act({ action: "closeSession", sessionId: selected.sessionId, keepCombined }, "Close session"); setCloseOpen(false); }}
      >
        {selected && selected.members.length > 1 && (
          <label className="flex items-center justify-between gap-3 text-sm text-stone-700">
            <span>Keep tables combined for the next party</span>
            <Switch checked={keepCombined} onCheckedChange={setKeepCombined} aria-label="Keep tables combined for the next party" />
          </label>
        )}
      </ConfirmDialog>
    </main>
  );
}
