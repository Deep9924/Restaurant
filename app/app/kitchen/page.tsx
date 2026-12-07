"use client";
import { useCallback, useEffect, useState } from "react";
import { staffApi } from "@/lib/client/api";
import { usePoll } from "@/lib/client/hooks";
import { staffPost } from "@/lib/client/offline";
import type { KdsOrder, StaffState } from "@/lib/client/types";
import { SkeletonRows } from "@/components/shared/primitives";
import { PinLogin } from "@/components/shared/PinLogin";
import { OfflineBanner } from "@/components/shared/OfflineBanner";
import { TestingBanner } from "@/components/shared/TestingBanner";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { KitchenBoard } from "@/components/kitchen/KitchenBoard";

export default function KitchenPage() {
  const [staff, setStaff] = useState<{ name: string; role: string } | null>(null);
  const [state, setState] = useState<StaffState | null>(null);
  const [station, setStation] = useState<string>("");
  const [voidTarget, setVoidTarget] = useState<KdsOrder | null>(null);
  const [, setTick] = useState(0);

  const load = useCallback(async () => {
    const { status, data } = await staffApi.load(station || undefined);
    if (status === 401) { setStaff(null); return; }
    if (data) { setState(data as unknown as StaffState); setStaff((data as unknown as StaffState).staff); }
  }, [station]);
  useEffect(() => { load(); }, [load]);
  usePoll(load, 4000);
  useEffect(() => { const id = setInterval(() => setTick((t) => t + 1), 1000); return () => clearInterval(id); }, []);

  if (!staff) return <PinLogin title="Kitchen display" onDone={(s) => { setStaff(s); load(); }} />;
  if (!state) return <main className="min-h-screen bg-[#171210] p-4" aria-label="Loading"><SkeletonRows rows={3} dark /></main>;

  const bump = async (itemId: number) => { await staffPost({ action: "bumpItem", itemId }, "Bump item"); load(); };
  const bumpAll = async (order: KdsOrder) => {
    for (const i of order.items) {
      if (i.status === "queued") await staffPost({ action: "bumpItem", itemId: i.id }, "Bump item");
    }
    load();
  };

  // Voiding is the escape hatch for orders that fired straight to the
  // kitchen in auto-review mode. Kitchen sign-ins can't void (the server
  // enforces the same rule) — the button simply isn't offered to them.
  const canVoid = staff.role !== "kitchen";
  return (
    <main className="min-h-screen bg-[#171210] text-stone-50">
      {state.testingMode && <TestingBanner />}
      <OfflineBanner />
      <KitchenBoard state={state} station={station} staffName={staff.name} onStation={setStation} onBump={bump} onBumpAll={bumpAll} onVoid={canVoid ? setVoidTarget : undefined} />
      <ConfirmDialog
        open={voidTarget !== null}
        title="Void this order?"
        description={voidTarget ? `${voidTarget.tableLabel || "Order"} — ${voidTarget.guestName}. It leaves the kitchen board and the bill. A paid website order is refunded automatically.` : undefined}
        confirmLabel="Void order"
        danger
        onClose={() => setVoidTarget(null)}
        onConfirm={async () => { if (voidTarget) await staffPost({ action: "voidOrder", orderId: voidTarget.orderId }, "Void order"); setVoidTarget(null); load(); }}
      />
    </main>
  );
}
