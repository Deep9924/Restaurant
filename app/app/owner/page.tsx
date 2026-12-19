"use client";
import { useCallback, useEffect, useState } from "react";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import { ownerApi } from "@/lib/client/api";
import { usePoll } from "@/lib/client/hooks";
import type { AskFn, ConfirmSpec, OwnerState } from "@/lib/client/types";
import { SkeletonRows } from "@/components/shared/primitives";
import { ConfirmDialog } from "@/components/shared/ConfirmDialog";
import { OwnerLogin } from "@/components/owner/OwnerLogin";
import { DashboardTab } from "@/components/owner/DashboardTab";
import { MenuTab } from "@/components/owner/MenuTab";
import { TablesTab } from "@/components/owner/TablesTab";
import { SettingsTab } from "@/components/owner/SettingsTab";
import { WebsiteTab } from "@/components/owner/WebsiteTab";
import { PromoteTab } from "@/components/owner/PromoteTab";
import { PromotionsTab } from "@/components/owner/PromotionsTab";
import { StaffTab } from "@/components/owner/StaffTab";
import { ScreensTab } from "@/components/owner/ScreensTab";
import { SetupTab, setupDoneCount } from "@/components/owner/SetupTab";
import { ChatsTab } from "@/components/owner/ChatsTab";

export default function OwnerPage() {
  const [authed, setAuthed] = useState<boolean | null>(null);
  const [state, setState] = useState<OwnerState | null>(null);
  const [tab, setTab] = useState("dashboard");
  const [msg, setMsg] = useState("");
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null);
  const ask: AskFn = (c) => setConfirm(c);

  const load = useCallback(async () => {
    const { status, data } = await ownerApi.load();
    if (status === 401 || status === 403) { setAuthed(false); return; }
    if (data) { setState(data as unknown as OwnerState); setAuthed(true); }
  }, []);
  useEffect(() => { load(); }, [load]);
  // The owner screen used to go stale until the owner's own next action —
  // sales and orders changed by staff/guests now refresh on a slow poll.
  usePoll(() => { if (authed) load(); }, 15000);

  const act = async (body: Record<string, unknown>) => {
    const { ok, data } = await ownerApi.post(body);
    if (!ok) setMsg((data as { error?: string }).error ?? "That did not work"); else setMsg("");
    load();
    return data;
  };

  if (authed === null) return <main className="min-h-dvh bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={3} /></div></main>;
  if (!authed) return <OwnerLogin onDone={() => { setAuthed(true); load(); }} />;
  if (!state) return <main className="min-h-dvh bg-stone-50 p-4" aria-label="Loading"><div className="max-w-5xl mx-auto"><SkeletonRows rows={3} /></div></main>;
  const r = state.restaurant;
  const doneCount = setupDoneCount(state);

  return (
    <main className="min-h-dvh bg-stone-50">
      {/* Desktop: the dashboard-standard left sidebar (brand, vertical
          nav, setup progress pinned to the bottom) with content beside
          it. Below lg it collapses to the sticky top bar + tab strip. */}
      <Tabs value={tab} onValueChange={setTab} className="lg:grid lg:grid-cols-[248px_minmax(0,1fr)] lg:items-start">
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-stone-200 px-4 py-2.5 flex flex-wrap items-center gap-2 lg:h-dvh lg:flex-col lg:flex-nowrap lg:items-stretch lg:gap-4 lg:border-b-0 lg:border-r lg:px-4 lg:py-5 lg:overflow-y-auto">
        <h1 className="font-display text-xl mr-1 lg:mr-0 lg:px-2">{r.name} <span className="text-stone-400 text-[15px]">· Owner</span></h1>
        <TabsList className="overflow-x-auto no-scrollbar max-w-full lg:flex-col lg:items-stretch lg:overflow-visible lg:bg-transparent lg:p-0 lg:gap-0.5" aria-label="Owner sections">
          {["dashboard", "menu", "promotions", "tables", "settings", "website", "promote", "staff", "screens", "chats", "setup"].map((t) => (
            <TabsTrigger key={t} value={t} className="shrink-0 min-h-11 px-3.5 lg:w-full lg:justify-start lg:data-[state=active]:bg-stone-900 lg:data-[state=active]:text-white lg:data-[state=active]:shadow-none">{t === "tables" ? "Tables & QR" : t === "website" ? "Website & embed" : t === "promote" ? "Promote" : t === "chats" ? "Chats" : t}</TabsTrigger>
          ))}
        </TabsList>
        <span className="ml-auto text-sm text-stone-500 tabular-nums lg:ml-0 lg:mt-auto lg:px-2">Setup: {doneCount} of 10 done</span>
      </header>
      <div className="min-w-0">
      {msg && <p className="mx-4 lg:mx-8 mt-3 lg:mt-6 text-sm bg-red-50 border border-red-200 text-red-800 rounded-xl px-3.5 py-2.5 animate-rise">{msg}</p>}
      <div className="p-4 lg:p-8 max-w-6xl lg:max-w-[1440px] mx-auto lg:mx-0 w-full min-w-0">
        <TabsContent value="dashboard"><DashboardTab state={state} /></TabsContent>
        <TabsContent value="menu"><MenuTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="promotions"><PromotionsTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="tables"><TablesTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="settings"><SettingsTab state={state} act={act} setMsg={setMsg} /></TabsContent>
        <TabsContent value="website"><WebsiteTab state={state} act={act} /></TabsContent>
        <TabsContent value="promote"><PromoteTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="staff"><StaffTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="screens"><ScreensTab state={state} act={act} ask={ask} /></TabsContent>
        <TabsContent value="chats"><ChatsTab act={act} /></TabsContent>
        <TabsContent value="setup"><SetupTab state={state} act={act} onGo={setTab} /></TabsContent>
      </div>
      </div>
      </Tabs>
      <ConfirmDialog
        open={confirm !== null}
        title={confirm?.title ?? ""}
        description={confirm?.description}
        confirmLabel={confirm?.label ?? "Confirm"}
        danger
        onClose={() => setConfirm(null)}
        onConfirm={async () => { if (confirm) await act(confirm.body); setConfirm(null); }}
      />
    </main>
  );
}
