import AsyncStorage from "@react-native-async-storage/async-storage";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { ReactNode } from "react";
import { mobileApi, type MobileRole } from "../api/client";
import { flushSafeActions, queueSafeAction, queueSummary } from "../api/offlineQueue";
import { modulesForRole, type ModuleId, type WorkspaceModule } from "./modules";

type Json = Record<string, unknown>;
type Row = Json & { id?: number; is86ed?: number; stockQty?: number; lowStockThreshold?: number; priceCents?: number; primaryTableId?: number; label?: string; name?: string; status?: string; tableLabel?: string; guestName?: string; qty?: number; totalCents?: number; dueCents?: number };

interface Props { role: MobileRole; userLabel: string; onSignOut: () => void }

const layoutKey = (role: MobileRole) => `tabletap:mobile-layout:${role}`;
const asRows = (value: unknown): Row[] => Array.isArray(value) ? value.filter((item): item is Row => Boolean(item && typeof item === "object")) : [];
const numberOf = (value: unknown) => typeof value === "number" ? value : 0;
const money = (cents: unknown) => `$${(numberOf(cents) / 100).toFixed(2)}`;

export function LockedWorkspace({ role, userLabel, onSignOut }: Props) {
  const baseModules = useMemo(() => modulesForRole(role), [role]);
  const [ordered, setOrdered] = useState<WorkspaceModule[]>(baseModules);
  const [active, setActive] = useState<ModuleId>(baseModules[0]?.id ?? "overview");
  const [locked, setLocked] = useState(true);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [snapshot, setSnapshot] = useState<Json>({});
  const [loading, setLoading] = useState(false);
  const [lastSync, setLastSync] = useState<Date | null>(null);
  const [pairCode, setPairCode] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [pairing, setPairing] = useState(false);
  const [queue, setQueue] = useState({ queued: 0, conflicts: 0 });
  const current = ordered.find((item) => item.id === active) ?? ordered[0];

  const load = useCallback(async () => {
    setLoading(true);
    if (role !== "admin") await flushSafeActions((body) => mobileApi.staffAction(body));
    const result = role === "admin" ? await mobileApi.admin() : ["owner", "manager"].includes(role) ? await mobileApi.owner() : await mobileApi.staff();
    setQueue(await queueSummary());
    if (result.ok) { setSnapshot(result.data); setLastSync(new Date()); setError(""); }
    else setError("Could not refresh this workspace. Check the connection and try again.");
    setLoading(false);
  }, [role]);

  useEffect(() => { setOrdered(baseModules); setActive(baseModules[0]?.id ?? "overview"); AsyncStorage.getItem(layoutKey(role)).then((raw) => { if (!raw) return; try { const ids = JSON.parse(raw) as ModuleId[]; const byId = new Map(baseModules.map((module) => [module.id, module])); const saved = ids.map((id) => byId.get(id)).filter((module): module is WorkspaceModule => Boolean(module)); setOrdered([...saved, ...baseModules.filter((module) => !ids.includes(module.id))]); } catch { /* use defaults */ } }); }, [baseModules, role]);
  useEffect(() => { if (!locked) { load(); const timer = setInterval(load, role === "admin" ? 30000 : 10000); return () => clearInterval(timer); } }, [load, locked, role]);

  const saveOrder = (next: WorkspaceModule[]) => { const ids = next.map((module) => module.id); setOrdered(next); void AsyncStorage.setItem(layoutKey(role), JSON.stringify(ids)); void mobileApi.saveLayout(ids); };
  const move = (index: number, delta: number) => { const target = index + delta; if (target < 0 || target >= ordered.length) return; const next = [...ordered]; [next[index], next[target]] = [next[target], next[index]]; saveOrder(next); };

  const unlock = async () => {
    setError("");
    if (role === "admin") {
      const result = await mobileApi.adminSignIn(email.trim(), password);
      if (!result.ok || !result.data.admin) { setError(result.data.error ?? "Platform-admin access is required to unlock this workstation."); return; }
    } else {
      const result = await mobileApi.signIn(email.trim(), password);
      if (!result.ok || !result.data.staff || !["owner", "manager"].includes(result.data.staff.role)) { setError(result.data.error ?? "Owner or manager access is required to unlock this workstation."); return; }
    }
    setLocked(false); setEditing(true); setPassword("");
  };

  const pair = async () => {
    if (!/^\d{6}$/.test(pairCode)) { setError("Enter the six-digit code from the owner Screens page."); return; }
    setPairing(true); setError("");
    try {
      const result = await mobileApi.pair(pairCode, deviceName.trim() || undefined);
      if (!result.ok || !result.data.screen) { setError(String(result.data.error ?? "Pairing failed. Ask the owner for a new code.")); return; }
      if (result.data.screen.moduleOrder?.length) { await AsyncStorage.setItem(layoutKey(role), JSON.stringify(result.data.screen.moduleOrder)); }
      setPairCode(""); setError(`Paired as ${result.data.screen.role}: ${result.data.screen.name}`);
    } finally { setPairing(false); }
  };

  const clearPairing = async () => { await mobileApi.clearPairedDevice(); setError("Local pairing cleared. The owner can revoke the server credential from Screens."); };

  const ownerAct = async (body: Json) => {
    if (role !== "owner") return;
    const result = await mobileApi.ownerAction(body);
    if (!result.ok) setError(String(result.data.error ?? "That menu action was not completed."));
    await load();
  };

  const act = async (body: Json) => {
    if (role === "admin") return;
    try {
      const result = await mobileApi.staffAction(body);
      if (!result.ok) setError(String(result.data.error ?? "That action was not completed."));
    } catch (error) {
      try { await queueSafeAction(body, error instanceof Error ? error.message : "Waiting for connection"); setError("Offline: safe action saved and will retry when connected."); }
      catch { setError("This action needs a live connection and was not saved."); }
    }
    setQueue(await queueSummary());
    await load();
  };

  return <SafeAreaView style={styles.safe}>
    <View style={styles.header}><View><Text style={styles.eyebrow}>TABLETAP MOBILE</Text><Text style={styles.title}>{userLabel}</Text></View><Pressable onPress={onSignOut}><Text style={styles.link}>Sign out</Text></Pressable></View>
    {locked ? <LockCard role={role} email={email} password={password} error={error} setEmail={setEmail} setPassword={setPassword} unlock={unlock} /> : <>
      <View style={styles.toolbar}><View><Text style={styles.sectionTitle}>Workspace</Text><Text style={styles.sync}>{loading ? "Syncing…" : lastSync ? `Synced ${lastSync.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : "Ready"}</Text>{(queue.queued > 0 || queue.conflicts > 0) && <Text style={styles.queue}>{queue.queued} queued · {queue.conflicts} conflicts</Text>}</View><Pressable onPress={() => { setEditing((value) => !value); setLocked(true); }}><Text style={styles.lockLink}>Lock device</Text></Pressable></View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moduleRail}>{ordered.map((module, index) => <View key={module.id} style={styles.moduleWrap}><Pressable onPress={() => setActive(module.id)} style={[styles.module, active === module.id && styles.moduleActive]}><Text style={styles.moduleIcon}>{module.icon}</Text><Text style={[styles.moduleText, active === module.id && styles.moduleTextActive]}>{module.shortLabel}</Text></Pressable>{editing && <View style={styles.reorder}><Pressable onPress={() => move(index, -1)}><Text style={styles.reorderText}>‹</Text></Pressable><Pressable onPress={() => move(index, 1)}><Text style={styles.reorderText}>›</Text></Pressable></View>}</View>)}</ScrollView>
      {editing && <Text style={styles.editHint}>Editing is enabled. Use the arrows to set this device’s order, then lock it for service.</Text>}
      <ScrollView contentContainerStyle={styles.content}><ModuleContent module={current} role={role} snapshot={snapshot} onAction={act} onOwnerAction={ownerAct} error={error} pairCode={pairCode} deviceName={deviceName} pairing={pairing} setPairCode={setPairCode} setDeviceName={setDeviceName} pair={pair} clearPairing={clearPairing} /></ScrollView>
    </>}
  </SafeAreaView>;
}

function LockCard({ role, email, password, error, setEmail, setPassword, unlock }: { role: MobileRole; email: string; password: string; error: string; setEmail: (value: string) => void; setPassword: (value: string) => void; unlock: () => void }) { return <View style={styles.lockCard}><Text style={styles.lockIcon}>▣</Text><Text style={styles.lockTitle}>Service mode is locked</Text><Text style={styles.muted}>The module layout is frozen so this device stays focused during service.</Text><TextInput style={styles.input} placeholder={role === "admin" ? "Platform admin email" : "Owner or manager email"} autoCapitalize="none" value={email} onChangeText={setEmail} /><TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={unlock} />{!!error && <Text style={styles.error}>{error}</Text>}<Pressable style={styles.primary} onPress={unlock}><Text style={styles.primaryText}>Unlock layout</Text></Pressable></View>; }

function ModuleContent({ module, role, snapshot, onAction, onOwnerAction, error, pairCode, deviceName, pairing, setPairCode, setDeviceName, pair, clearPairing }: { module?: WorkspaceModule; role: MobileRole; snapshot: Json; onAction: (body: Json) => Promise<void>; onOwnerAction: (body: Json) => Promise<void>; error: string; pairCode: string; deviceName: string; pairing: boolean; setPairCode: (value: string) => void; setDeviceName: (value: string) => void; pair: () => Promise<void>; clearPairing: () => Promise<void> }) {
  const report = (snapshot.report ?? snapshot.overview) as Json;
  const inventory = (snapshot.inventory ?? {}) as Json;
  const [stockDrafts, setStockDrafts] = useState<Record<string, { stock: string; threshold: string }>>({});
  const floor = asRows(snapshot.floor); const orders = asRows(snapshot.pendingOrders); const calls = asRows(snapshot.calls); const kds = asRows(snapshot.kds); const menu = asRows(snapshot.menu); const staff = asRows(snapshot.staff); const restaurants = asRows(snapshot.restaurants); const purchaseOrders = asRows(snapshot.purchaseOrders); const restockItems = menu.flatMap((category) => asRows(category.items)).filter((item) => numberOf(item.stockQty) >= 0 && numberOf(item.stockQty) <= numberOf(item.lowStockThreshold)).map((item) => ({ itemId: item.id, qty: Math.max(1, numberOf(item.lowStockThreshold) * 2 - numberOf(item.stockQty)) }));
  if (!module) return null;
  if (module.id === "overview") return <><Hero title={role === "admin" ? "See the whole platform." : "Your restaurant at a glance."} subtitle="Live data comes from the existing TableTap API. Sensitive actions remain protected by the server role matrix." /><MetricGrid metrics={role === "admin" ? [["Restaurants", String(numberOf(report.restaurants))], ["Orders today", String(numberOf(report.ordersToday))], ["Revenue", money(report.revenueTodayCents)]] : [["Orders today", String(numberOf(report.ordersToday))], ["Sales", money(report.salesCents)], ["Tips", money(report.tipsCents)]]} /></>;
  if (module.id === "floor") return <Section title="Floor plan" subtitle={`${floor.length} tables or active groups`}><RowList rows={floor} empty="No floor data yet." render={(row) => <View style={styles.listRow}><View style={styles.statusDot} /><View style={styles.rowMain}><Text style={styles.rowTitle}>Table {String(row.label ?? "—")}</Text><Text style={styles.rowMeta}>{String(row.status ?? "empty")} · {numberOf(row.pendingCount)} pending · {money(row.dueCents)} due</Text></View>{role !== "owner" && row.status === "empty" && <Pressable style={styles.smallButton} onPress={() => onAction({ action: "openSession", tableId: row.primaryTableId, guestCount: 0 })}><Text style={styles.smallButtonText}>Open</Text></Pressable>}</View>} /></Section>;
  if (module.id === "orders") return <Section title="Orders & approvals" subtitle="Review work before it reaches the kitchen."><RowList rows={orders} empty="No pending orders." render={(row) => <View style={styles.listRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>{String(row.guestName ?? "Guest")} · Table {String(row.tableLabel ?? "—")}</Text><Text style={styles.rowMeta}>{asRows(row.items).length} items · {money(row.subtotalCents)}</Text></View><View style={styles.actionStack}><Pressable style={styles.smallButton} onPress={() => onAction({ action: "approveOrder", orderId: row.id })}><Text style={styles.smallButtonText}>Approve</Text></Pressable><Pressable style={styles.dangerButton} onPress={() => onAction({ action: "rejectOrder", orderId: row.id, reason: "Rejected from mobile" })}><Text style={styles.dangerText}>Reject</Text></Pressable></View></View>} /></Section>;
  if (module.id === "calls") return <Section title="Waiter calls" subtitle="Resolve the oldest request first."><RowList rows={calls} empty="No open calls." render={(row) => <View style={styles.listRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>Table {String(row.tableLabel ?? "—")}</Text><Text style={styles.rowMeta}>{String(row.reason ?? "Needs assistance")}</Text></View><Pressable style={styles.smallButton} onPress={() => onAction({ action: "callClear", callId: row.id })}><Text style={styles.smallButtonText}>Clear</Text></Pressable></View>} /></Section>;
  if (module.id === "kitchen") return <Section title="Kitchen tickets" subtitle="Bump items as they leave the station, or fire the next course from the server."><RowList rows={kds} empty="No active tickets." render={(row) => <View style={styles.ticket}><Text style={styles.rowTitle}>#{String(row.orderId ?? "—")} · {String(row.tableLabel ?? row.guestName ?? "Order")}</Text><Text style={styles.rowMeta}>{asRows(row.items).length} items · {String(row.status ?? "queued")}</Text><View style={styles.actionStack}><Pressable style={styles.primarySmall} onPress={() => { const items = asRows(row.items); if (items[0]?.id) void onAction({ action: "bumpItem", itemId: items[0].id }); }}><Text style={styles.primaryText}>Bump next item</Text></Pressable><Pressable style={styles.smallButton} onPress={() => { const courses = asRows(row.items).map((item) => Number(item.course)).filter((course) => Number.isInteger(course) && course > 0); const nextCourse = courses.length ? Math.max(...courses) + 1 : 2; void onAction({ action: "fireCourse", orderId: row.orderId, course: nextCourse }); }}><Text style={styles.smallButtonText}>Fire next course</Text></Pressable></View></View>} /></Section>;
  if (module.id === "menu" || module.id === "pos") return <Section title={module.label} subtitle={`${menu.length} categories loaded from the restaurant menu.`}>
    {role === "owner" && <View style={styles.info}><Text style={styles.rowTitle}>Purchase orders</Text>{restockItems.length > 0 && <Pressable style={styles.smallButton} onPress={() => void onOwnerAction({ action: "createPurchaseOrder", supplier: "Restock", items: restockItems })}><Text style={styles.smallButtonText}>Create restock order</Text></Pressable>}{purchaseOrders.length === 0 ? <Text style={styles.rowMeta}>No purchase orders yet.</Text> : <RowList rows={purchaseOrders.slice(-5).reverse()} empty="No purchase orders." render={(order) => <View style={styles.listRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>#{String(order.id)} · {String(order.supplier ?? "Supplier")}</Text><Text style={styles.rowMeta}>{String(order.status ?? "ordered")} · {asRows(order.items).length} line items</Text></View>{order.status !== "received" && order.status !== "cancelled" && <Pressable style={styles.smallButton} onPress={() => void onOwnerAction({ action: "receivePurchaseOrder", id: order.id })}><Text style={styles.smallButtonText}>Receive</Text></Pressable>}</View>} />}</View>}
    {role === "owner" && module.id === "menu" && (numberOf(inventory.outOfStockCount) > 0 || numberOf(inventory.lowStockCount) > 0) && <View style={styles.alert}><Text style={styles.alertTitle}>Inventory alerts</Text><Text style={styles.alertText}>{numberOf(inventory.outOfStockCount)} out of stock · {numberOf(inventory.lowStockCount)} at or below threshold</Text></View>}
    <RowList rows={menu} empty="No menu data." render={(row) => <View><Text style={styles.categoryTitle}>{String(row.name ?? "Category")}</Text><RowList rows={asRows(row.items)} empty="No items." render={(item) => { const draft = stockDrafts[String(item.id)] ?? { stock: String(item.stockQty ?? -1), threshold: String(item.lowStockThreshold ?? 5) }; const tracked = numberOf(item.stockQty) >= 0; const low = tracked && numberOf(item.stockQty) <= numberOf(item.lowStockThreshold); return <View style={styles.inventoryRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>{String(item.name ?? "Menu item")}</Text><Text style={styles.rowMeta}>{item.is86ed === 1 ? "86’d · hidden from new orders" : money(item.priceCents)}{role === "owner" ? tracked ? low ? " · LOW STOCK" : ` · ${item.stockQty} on hand` : " · Not tracked" : ""}</Text></View>{role === "owner" && module.id === "menu" && <View style={styles.inventoryControls}><TextInput style={styles.stockInput} keyboardType="number-pad" value={draft.stock} onChangeText={(value) => setStockDrafts((all) => ({ ...all, [String(item.id)]: { ...draft, stock: value } }))} /><TextInput style={styles.stockInput} keyboardType="number-pad" value={draft.threshold} onChangeText={(value) => setStockDrafts((all) => ({ ...all, [String(item.id)]: { ...draft, threshold: value } }))} /><Pressable style={styles.smallButton} onPress={() => void onOwnerAction({ action: "updateStock", id: item.id, stockQty: Number(draft.stock), lowStockThreshold: Number(draft.threshold) })}><Text style={styles.smallButtonText}>Save</Text></Pressable><Pressable style={item.is86ed === 1 ? styles.restoreButton : styles.dangerButton} onPress={() => void onOwnerAction({ action: "toggle86", id: item.id })}><Text style={item.is86ed === 1 ? styles.restoreText : styles.dangerText}>{item.is86ed === 1 ? "Restore" : "86 it"}</Text></Pressable></View>}</View>; }} /></View>} /></Section>;
  if (module.id === "team") return <Section title="Team" subtitle="Access is controlled by the server role matrix."><RowList rows={staff} empty="No staff loaded." render={(row) => <View style={styles.listRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>{String(row.name ?? "Staff member")}</Text><Text style={styles.rowMeta}>{String(row.role ?? "staff")} · {row.active === 1 ? "Active" : "Inactive"}</Text></View></View>} /></Section>;
  if (module.id === "reports") return <><Hero title="Reports on the move." subtitle="The mobile view starts with the same report totals as the desktop owner surface." /><MetricGrid metrics={[["Orders", String(numberOf(report.ordersToday))], ["Sales", money(report.salesCents ?? report.revenueTodayCents)], ["Payments", String(numberOf(report.paymentsToday))]]} /></>;
  if (module.id === "settings") return <Section title="Settings" subtitle="Pair this workstation once, then keep service mode locked during a shift."><View style={styles.info}><Text style={styles.rowTitle}>Current workspace role</Text><Text style={styles.rowMeta}>{role}</Text><Text style={styles.rowMeta}>Layout edits require re-authentication.</Text></View><TextInput style={styles.input} placeholder="Six-digit pairing code" keyboardType="number-pad" maxLength={6} value={pairCode} onChangeText={setPairCode} /><TextInput style={styles.input} placeholder="Workstation name (optional)" value={deviceName} onChangeText={setDeviceName} /><Pressable style={styles.primary} onPress={() => void pair()} disabled={pairing}><Text style={styles.primaryText}>{pairing ? "Pairing…" : "Pair workstation"}</Text></Pressable><Pressable style={styles.secondary} onPress={() => void clearPairing()}><Text style={styles.secondaryText}>Clear local pairing</Text></Pressable></Section>;
  if (module.id === "overview" && restaurants.length) return <Section title="Restaurants"><RowList rows={restaurants} empty="No restaurants." render={(row) => <View style={styles.listRow}><View style={styles.rowMain}><Text style={styles.rowTitle}>{String(row.name ?? row.slug)}</Text><Text style={styles.rowMeta}>{String(row.status ?? "active")} · {numberOf(row.ordersToday)} orders today</Text></View></View>} /></Section>;
  return <Section title={module.label}><Text style={styles.muted}>This module is ready for its next workflow slice.</Text>{!!error && <Text style={styles.error}>{error}</Text>}</Section>;
}

function Hero({ title, subtitle }: { title: string; subtitle: string }) { return <View style={styles.hero}><Text style={styles.heroLabel}>LIVE WORKSPACE</Text><Text style={styles.heroTitle}>{title}</Text><Text style={styles.heroMuted}>{subtitle}</Text></View>; }
function MetricGrid({ metrics }: { metrics: string[][] }) { return <View style={styles.grid}>{metrics.map(([label, value]) => <View key={label} style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>)}</View>; }
function Section({ title, subtitle, children }: { title: string; subtitle?: string; children: ReactNode }) { return <View style={styles.section}><Text style={styles.sectionTitle}>{title}</Text>{subtitle && <Text style={styles.muted}>{subtitle}</Text>}{children}</View>; }
function RowList({ rows, empty, render }: { rows: Row[]; empty: string; render: (row: Row) => ReactNode }) { return rows.length ? <View style={styles.list}>{rows.map((row, index) => <View key={String(row.id ?? index)}>{render(row)}</View>)}</View> : <Text style={styles.empty}>{empty}</Text>; }

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: "#faf8f5" }, header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#e7e5e4" }, eyebrow: { color: "#b3401e", fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }, title: { color: "#1c1917", fontSize: 20, fontWeight: "800", marginTop: 2 }, link: { color: "#78716c", fontWeight: "700" }, toolbar: { paddingHorizontal: 20, paddingTop: 18, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, sectionTitle: { fontSize: 14, fontWeight: "800", color: "#44403c", textTransform: "uppercase", letterSpacing: 1 }, sync: { color: "#a8a29e", fontSize: 11, marginTop: 3 }, queue: { color: "#b45309", fontSize: 11, marginTop: 3, fontWeight: "700" }, lockLink: { color: "#b3401e", fontWeight: "800" }, moduleRail: { paddingHorizontal: 16, gap: 8, paddingTop: 12, paddingBottom: 8 }, moduleWrap: { alignItems: "center" }, module: { minWidth: 74, alignItems: "center", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14, backgroundColor: "#f3efe9" }, moduleActive: { backgroundColor: "#1c1917" }, moduleIcon: { fontSize: 20, color: "#b3401e", marginBottom: 3 }, moduleText: { fontSize: 12, color: "#57534e", fontWeight: "700" }, moduleTextActive: { color: "#fff" }, reorder: { flexDirection: "row", gap: 12, marginTop: 2 }, reorderText: { color: "#b3401e", fontSize: 20, fontWeight: "800" }, editHint: { marginHorizontal: 20, marginTop: 8, padding: 10, color: "#92400e", backgroundColor: "#fffbeb", borderRadius: 10, fontSize: 12 }, content: { padding: 20, gap: 14, paddingBottom: 40 }, hero: { backgroundColor: "#1c1917", borderRadius: 22, padding: 22 }, heroLabel: { color: "#f59e0b", fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 27, fontWeight: "800", marginTop: 8, lineHeight: 33 }, heroMuted: { color: "#d6d3d1", lineHeight: 20, marginTop: 8 }, muted: { color: "#78716c", lineHeight: 20, marginTop: 8 }, grid: { flexDirection: "row", gap: 10 }, metric: { flex: 1, backgroundColor: "#fff", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#e7e5e4" }, metricLabel: { color: "#78716c", fontSize: 12 }, metricValue: { color: "#1c1917", fontWeight: "800", marginTop: 8 }, alert: { backgroundColor: "#fff7ed", borderColor: "#fed7aa", borderWidth: 1, borderRadius: 12, padding: 12, marginTop: 12 }, alertTitle: { color: "#9a3412", fontWeight: "800" }, alertText: { color: "#c2410c", fontSize: 12, marginTop: 3 }, inventoryRow: { paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#f3f0ec" }, inventoryControls: { flexDirection: "row", alignItems: "center", gap: 5 }, stockInput: { width: 42, height: 36, borderWidth: 1, borderColor: "#d6d3d1", borderRadius: 8, textAlign: "center", fontSize: 13 }, categoryTitle: { color: "#44403c", fontSize: 13, fontWeight: "800", marginTop: 14 }, restoreButton: { borderWidth: 1, borderColor: "#bbf7d0", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 7 }, restoreText: { color: "#15803d", fontSize: 12, fontWeight: "800" }, section: { backgroundColor: "#fff", borderRadius: 18, padding: 16, borderWidth: 1, borderColor: "#e7e5e4" }, list: { marginTop: 12 }, listRow: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#f3f0ec" }, rowMain: { flex: 1 }, rowTitle: { color: "#1c1917", fontWeight: "800" }, rowMeta: { color: "#78716c", fontSize: 12, marginTop: 4 }, statusDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: "#10b981", marginRight: 10 }, actionStack: { gap: 6 }, smallButton: { backgroundColor: "#1c1917", borderRadius: 9, paddingHorizontal: 11, paddingVertical: 8 }, smallButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" }, dangerButton: { borderColor: "#fecaca", borderWidth: 1, borderRadius: 9, paddingHorizontal: 11, paddingVertical: 7 }, dangerText: { color: "#b91c1c", fontSize: 12, fontWeight: "800" }, ticket: { padding: 14, borderRadius: 14, backgroundColor: "#f8f5f1", marginTop: 10 }, primarySmall: { backgroundColor: "#b3401e", borderRadius: 9, alignItems: "center", paddingVertical: 9, marginTop: 10 }, primaryText: { color: "#fff", fontWeight: "800", fontSize: 12 }, info: { backgroundColor: "#f8f5f1", borderRadius: 12, padding: 14, marginTop: 12 }, empty: { color: "#78716c", paddingVertical: 18 }, lockCard: { margin: 20, padding: 22, backgroundColor: "#fff", borderRadius: 22, borderWidth: 1, borderColor: "#e7e5e4" }, lockIcon: { color: "#b3401e", fontSize: 30 }, lockTitle: { color: "#1c1917", fontSize: 24, fontWeight: "800", marginTop: 12 }, input: { minHeight: 50, borderWidth: 1, borderColor: "#d6d3d1", borderRadius: 12, paddingHorizontal: 14, marginTop: 12, fontSize: 16 }, secondary: { borderWidth: 1, borderColor: "#d6d3d1", minHeight: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 10 }, secondaryText: { color: "#57534e", fontWeight: "800" }, primary: { backgroundColor: "#1c1917", minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 14 }, error: { color: "#b91c1c", marginTop: 10, lineHeight: 18 } });
