import { useMemo, useState } from "react";
import { Pressable, SafeAreaView, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { mobileApi, type MobileRole } from "../api/client";
import { modulesForRole, type ModuleId } from "./modules";

interface Props { role: MobileRole; userLabel: string; onSignOut: () => void }

export function LockedWorkspace({ role, userLabel, onSignOut }: Props) {
  const available = useMemo(() => modulesForRole(role), [role]);
  const [active, setActive] = useState<ModuleId>(available[0]?.id ?? "overview");
  const [locked, setLocked] = useState(true);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const current = available.find((item) => item.id === active) ?? available[0];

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

  return (
    <SafeAreaView style={styles.safe}>
      <View style={styles.header}>
        <View><Text style={styles.eyebrow}>TABLETAP MOBILE</Text><Text style={styles.title}>{userLabel}</Text></View>
        <Pressable onPress={onSignOut}><Text style={styles.link}>Sign out</Text></Pressable>
      </View>
      {locked ? <View style={styles.lockCard}>
        <Text style={styles.lockIcon}>▣</Text><Text style={styles.lockTitle}>Service mode is locked</Text>
        <Text style={styles.muted}>The module layout is frozen so this device stays focused during service.</Text>
        <TextInput style={styles.input} placeholder="Owner or manager email" autoCapitalize="none" value={email} onChangeText={setEmail} />
        <TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={unlock} />
        {!!error && <Text style={styles.error}>{error}</Text>}
        <Pressable style={styles.primary} onPress={unlock}><Text style={styles.primaryText}>Unlock layout</Text></Pressable>
      </View> : <>
        <View style={styles.toolbar}><Text style={styles.sectionTitle}>Workspace</Text><Pressable onPress={() => { setEditing((value) => !value); setLocked(true); }}><Text style={styles.lockLink}>Lock device</Text></Pressable></View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.moduleRail}>{available.map((module) => <Pressable key={module.id} onPress={() => setActive(module.id)} style={[styles.module, active === module.id && styles.moduleActive]}><Text style={styles.moduleIcon}>{module.icon}</Text><Text style={[styles.moduleText, active === module.id && styles.moduleTextActive]}>{module.shortLabel}</Text></Pressable>)}</ScrollView>
        {editing && <Text style={styles.editHint}>Layout editing is enabled. Reordering will be persisted to the device profile in the next mobile phase.</Text>}
        <ScrollView contentContainerStyle={styles.content}><View style={styles.hero}><Text style={styles.heroLabel}>{current?.label ?? "Workspace"}</Text><Text style={styles.heroTitle}>{role === "kitchen" ? "Keep the line moving." : role === "server" ? "See what needs attention first." : "Your restaurant at a glance."}</Text><Text style={styles.muted}>This mobile module is connected to the existing TableTap API and is ready for the next workflow slice.</Text></View><View style={styles.grid}><Metric label="Live status" value="Connected" /><Metric label="Role" value={role} /><Metric label="Sync" value="15 sec" /></View></ScrollView>
      </>}
    </SafeAreaView>
  );
}

function Metric({ label, value }: { label: string; value: string }) { return <View style={styles.metric}><Text style={styles.metricLabel}>{label}</Text><Text style={styles.metricValue}>{value}</Text></View>; }

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: "#faf8f5" }, header: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 16, flexDirection: "row", justifyContent: "space-between", alignItems: "center", borderBottomWidth: 1, borderBottomColor: "#e7e5e4" }, eyebrow: { color: "#b3401e", fontSize: 11, fontWeight: "800", letterSpacing: 1.4 }, title: { color: "#1c1917", fontSize: 20, fontWeight: "800", marginTop: 2 }, link: { color: "#78716c", fontWeight: "700" }, toolbar: { paddingHorizontal: 20, paddingTop: 18, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }, sectionTitle: { fontSize: 14, fontWeight: "800", color: "#44403c", textTransform: "uppercase", letterSpacing: 1 }, lockLink: { color: "#b3401e", fontWeight: "800" }, moduleRail: { paddingHorizontal: 16, gap: 8, paddingTop: 12, paddingBottom: 8 }, module: { minWidth: 74, alignItems: "center", paddingVertical: 10, paddingHorizontal: 10, borderRadius: 14, backgroundColor: "#f3efe9" }, moduleActive: { backgroundColor: "#1c1917" }, moduleIcon: { fontSize: 20, color: "#b3401e", marginBottom: 3 }, moduleText: { fontSize: 12, color: "#57534e", fontWeight: "700" }, moduleTextActive: { color: "#fff" }, editHint: { marginHorizontal: 20, marginTop: 8, padding: 10, color: "#92400e", backgroundColor: "#fffbeb", borderRadius: 10, fontSize: 12 }, content: { padding: 20, gap: 14 }, hero: { backgroundColor: "#1c1917", borderRadius: 22, padding: 22 }, heroLabel: { color: "#f59e0b", fontSize: 12, fontWeight: "800", textTransform: "uppercase", letterSpacing: 1 }, heroTitle: { color: "#fff", fontSize: 27, fontWeight: "800", marginTop: 8, lineHeight: 33 }, muted: { color: "#78716c", lineHeight: 20, marginTop: 8 }, grid: { flexDirection: "row", gap: 10 }, metric: { flex: 1, backgroundColor: "#fff", borderRadius: 16, padding: 14, borderWidth: 1, borderColor: "#e7e5e4" }, metricLabel: { color: "#78716c", fontSize: 12 }, metricValue: { color: "#1c1917", fontWeight: "800", marginTop: 8 }, lockCard: { margin: 20, padding: 22, backgroundColor: "#fff", borderRadius: 22, borderWidth: 1, borderColor: "#e7e5e4" }, lockIcon: { color: "#b3401e", fontSize: 30 }, lockTitle: { color: "#1c1917", fontSize: 24, fontWeight: "800", marginTop: 12 }, input: { minHeight: 50, borderWidth: 1, borderColor: "#d6d3d1", borderRadius: 12, paddingHorizontal: 14, marginTop: 12, fontSize: 16 }, primary: { backgroundColor: "#1c1917", minHeight: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", marginTop: 14 }, primaryText: { color: "#fff", fontWeight: "800", fontSize: 16 }, error: { color: "#b91c1c", marginTop: 10, lineHeight: 18 } });
