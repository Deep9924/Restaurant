"use client";
import { useCallback, useEffect, useState } from "react";
import { Switch } from "@/components/ui/switch";
import { staffApi, authApi } from "@/lib/client/api";
import { usePoll } from "@/lib/client/hooks";
import { staffPost } from "@/lib/client/offline";
import type { FloorEntry, StaffState } from "@/lib/client/types";
import { money } from "@/components/shared/format";
import { btnSmOutline, SkeletonRows } from "@/components/shared/primitives";
import { PinLogin } from "@/components/shared/PinLogin";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { TestingBanner } from "@/components/shared/TestingBanner";
import { ConfirmDialog, PinConfirmDialog } from "@/components/shared/ConfirmDialog";
import { WaiterCalls } from "@/components/staff/WaiterCalls";
import { PendingOrders } from "@/components/staff/PendingOrderCard";
import { AwaitingPayment } from "@/components/staff/AwaitingPayment";
import { FloorGrid } from "@/components/staff/FloorGrid";
import { SessionPanel } from "@/components/staff/SessionPanel";
import { RewardRedeem } from "@/components/staff/RewardRedeem";

export default function StaffPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<StaffState | null>(null);
  const [selected, setSelected] = useState<FloorEntry | null>(null);
  const [combineSel, setCombineSel] = useState<number[]>([]);
  const [combineMode, setCombineMode] = useState(false);
  const [msg, setMsg] = useState("");
  const [blockTarget, setBlockTarget] = useState<{ sessionId: number; deviceId: string } | null>(null);
  const [writeOffShare, setWriteOffShare] = useState<{ id: number; label: string; amountCents: number } | null>(null);
  const [separateTarget, setSeparateTarget] = useState<{ id: number; label: string } | null>(null);
  const [combineOpen, setCombineOpen] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [keepCombined, setKeepCombined] = useState(false);

  const load = useCallback(async () => {
    const { status, data } = await staffApi.load();
    if (status === 401) { setStaff(null); return; }
    if (data) { setState(data as unknown as StaffState); setStaff((data as unknown as StaffState).staff); }
  }, []);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 4000);

  useEffect(() => {
    if (selected && state) {
      const fresh = state.floor.find((f) => f.primaryTableId === selected.primaryTableId);
      if (fresh) setSelected(fresh);
    }
  }, [state]);

  if (!staff) return <PinLogin title="Staff tablet" onDone={(s) => { setStaff(s); load(); }} />;
  if (!state) return <main className="min-h-dvh bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={4} /></div></main>;

  const act = async (body: Record<string, unknown>, label: string) => {
    const { ok, data, queued } = await staffPost(body, label);
    if (queued) setMsg("You are offline — that change is queued and will sync.");
    else if (!ok) setMsg((data as { error?: string }).error ?? "That did not work");
    else setMsg("");
    load();
    return { ok, data, queued };
  };

  return (
    <main className="min-h-dvh bg-stone-50">
      <OfflineBanner />
      {state.testingMode && <TestingBanner />}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex items-center gap-3">
        <h1 className="font-display text-xl">Floor</h1>
        <span className="text-[13px] text-stone-500">{staff.name} · <span className="capitalize">{staff.role}</span></span>
        <span className="ml-auto flex gap-2">
          <a href="/pos" className={btnSmOutline}>POS</a>
          <a href="/kitchen" className={btnSmOutline}>Kitchen</a>
          <button onClick={async () => { await authApi.logout(); setStaff(null); }} className={btnSmOutline}>Sign out</button>
        </span>
      </header>
      {msg && <p className="mx-4 mt-3 text-sm bg-amber-50 border border-amber-200 text-amber-900 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}

      {/* Mobile order: calls → approvals → floor → table panel → redeem.
          Desktop: panel + redeem sit in the right column. */}
      <div className="grid md:grid-cols-[1fr_340px] lg:grid-cols-[1fr_380px] gap-4 p-4 lg:p-5 items-start">
        <div>
          <WaiterCalls calls={state.calls} act={act} />
          <PendingOrders orders={state.pendingOrders} act={act} onBlock={setBlockTarget} />
          <AwaitingPayment orders={state.awaitingPayment ?? []} />
          <FloorGrid floor={state.floor} selectedId={selected?.primaryTableId ?? null} combineSel={combineSel} combineMode={combineMode}
            onSelect={setSelected}
            onToggleCombineMode={() => { setCombineMode((m) => !m); setCombineSel([]); }}
            onToggleCombine={(id, on) => setCombineSel(on ? [...combineSel, id] : combineSel.filter((x) => x !== id))}
            onCombineRequest={() => setCombineOpen(true)} onClearCombine={() => setCombineSel([])} />
        </div>

        <div className="grid gap-4 md:sticky md:top-[68px]">
          <SessionPanel state={state} selected={selected} act={act}
            onRequestClose={() => { setKeepCombined(false); setCloseOpen(true); }}
            onWriteOff={setWriteOffShare} onSeparate={setSeparateTarget} />
          <RewardRedeem act={act} sessionId={selected?.sessionId} onMessage={setMsg} />
        </div>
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
        onConfirm={async () => { await act({ action: "combine", tableIds: combineSel }, "Combine tables"); setCombineSel([]); setCombineMode(false); setCombineOpen(false); }}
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
