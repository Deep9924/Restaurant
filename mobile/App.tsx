import { useEffect, useState } from "react";
import { Pressable, SafeAreaView, StyleSheet, Text, TextInput, View } from "react-native";
import { StatusBar } from "expo-status-bar";
import { mobileApi, type MobileRole, type SessionUser } from "./src/api/client";
import { LockedWorkspace } from "./src/workspace/LockedWorkspace";

export default function App() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [adminMode, setAdminMode] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const staff = await mobileApi.currentUser();
        if (active && staff.ok && staff.data.staff) { setUser(staff.data.staff); return; }
        const admin = await mobileApi.currentAdmin();
        if (active && admin.ok && admin.data.admin) setUser({ email: admin.data.admin.email, role: "admin" });
      } catch { /* show the sign-in screen when the server is unavailable */ }
    })();
    return () => { active = false; };
  }, []);

  const signIn = async () => {
    setBusy(true); setError("");
    try {
      if (adminMode) {
        const result = await mobileApi.adminSignIn(email.trim(), password);
        if (!result.ok || !result.data.admin) { setError(result.data.error ?? "Admin email or password not recognised"); return; }
        setUser({ email: result.data.admin.email, role: "admin" });
      } else {
        const result = await mobileApi.signIn(email.trim(), password);
        if (!result.ok || !result.data.staff) { setError(result.data.error ?? "Email or password not recognised"); return; }
        setUser(result.data.staff);
      }
    } catch (error) {
      setError(error instanceof Error ? error.message : "Could not connect to the TableTap server.");
    } finally {
      setBusy(false);
    }
  };

  if (user) return <><StatusBar style="dark" /><LockedWorkspace role={user.role} userLabel={user.name ?? user.email ?? "TableTap user"} onSignOut={async () => { if (user.role === "admin") await mobileApi.adminSignOut(); else await mobileApi.signOut(); setUser(null); }} /></>;

  return <><StatusBar style="dark" /><SafeAreaView style={styles.safe}><View style={styles.card}><Text style={styles.mark}>E</Text><Text style={styles.eyebrow}>TABLETAP MOBILE</Text><Text style={styles.title}>Run service from anywhere.</Text><Text style={styles.muted}>{adminMode ? "Platform admins can monitor restaurants and AI usage across the network." : "Owners and managers can open their restaurant workspace from anywhere."}</Text><View style={styles.modeRow}><Pressable onPress={() => { setAdminMode(false); setError(""); }} style={[styles.mode, !adminMode && styles.modeActive]}><Text style={[styles.modeText, !adminMode && styles.modeTextActive]}>Restaurant</Text></Pressable><Pressable onPress={() => { setAdminMode(true); setError(""); }} style={[styles.mode, adminMode && styles.modeActive]}><Text style={[styles.modeText, adminMode && styles.modeTextActive]}>Platform admin</Text></Pressable></View><TextInput style={styles.input} placeholder="Email" autoCapitalize="none" value={email} onChangeText={setEmail} /><TextInput style={styles.input} placeholder="Password" secureTextEntry value={password} onChangeText={setPassword} onSubmitEditing={signIn} />{!!error && <Text style={styles.error}>{error}</Text>}<Pressable style={styles.primary} disabled={busy} onPress={signIn}><Text style={styles.primaryText}>{busy ? "Signing in…" : "Sign in"}</Text></Pressable><View style={styles.note}><Text style={styles.noteTitle}>Designed for service</Text><Text style={styles.muted}>The next screen is a role-specific modular workspace with a lock that requires manager authorization to edit.</Text></View></View></SafeAreaView></>;
}

const styles = StyleSheet.create({ safe: { flex: 1, backgroundColor: "#faf8f5", justifyContent: "center", padding: 20 }, card: { backgroundColor: "#fff", borderRadius: 24, padding: 24, borderWidth: 1, borderColor: "#e7e5e4" }, mark: { width: 36, height: 36, borderRadius: 18, backgroundColor: "#b3401e", color: "#fff", textAlign: "center", paddingTop: 8, fontWeight: "800", marginBottom: 18 }, eyebrow: { color: "#b3401e", fontSize: 11, fontWeight: "800", letterSpacing: 1.5 }, title: { color: "#1c1917", fontSize: 30, fontWeight: "800", marginTop: 8, lineHeight: 36 }, muted: { color: "#78716c", lineHeight: 20, marginTop: 10 }, modeRow: { flexDirection: "row", gap: 8, marginTop: 18 }, mode: { flex: 1, minHeight: 42, borderRadius: 10, backgroundColor: "#f3efe9", justifyContent: "center", alignItems: "center" }, modeActive: { backgroundColor: "#1c1917" }, modeText: { color: "#57534e", fontWeight: "700", fontSize: 12 }, modeTextActive: { color: "#fff" }, input: { minHeight: 52, borderWidth: 1, borderColor: "#d6d3d1", borderRadius: 12, paddingHorizontal: 14, marginTop: 14, fontSize: 16 }, primary: { minHeight: 52, borderRadius: 12, backgroundColor: "#1c1917", alignItems: "center", justifyContent: "center", marginTop: 14 }, primaryText: { color: "#fff", fontWeight: "800", fontSize: 16 }, error: { color: "#b91c1c", marginTop: 10 }, note: { borderTopWidth: 1, borderTopColor: "#e7e5e4", marginTop: 22, paddingTop: 16 }, noteTitle: { color: "#1c1917", fontWeight: "800" } });
