import React, { useEffect, useMemo, useState } from "react";
import { SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View, ActivityIndicator } from "react-native";
import * as SecureStore from "expo-secure-store";
import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";

type Tab = "Home" | "Attendance" | "My Requests" | "Profile";
type Theme = { bg: string; panel: string; panel2: string; text: string; muted: string; teal: string; line: string; };
type StaffProfile = { user_id: string; display_name: string; role: string; employee_id: string | null; is_active: boolean; mobile_access_approved: boolean; };
const dark: Theme = { bg: "#0b1724", panel: "#152636", panel2: "#1b3454", text: "#e4edf5", muted: "#9aafc1", teal: "#51c9b9", line: "#29445a" };
const light: Theme = { bg: "#f3f7f8", panel: "#ffffff", panel2: "#e7f2f1", text: "#152636", muted: "#607789", teal: "#168f83", line: "#d7e3e7" };
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const supabase: SupabaseClient | null = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        storage: {
          getItem: (key) => SecureStore.getItemAsync(key),
          setItem: (key, value) => SecureStore.setItemAsync(key, value),
          removeItem: (key) => SecureStore.deleteItemAsync(key),
        },
        autoRefreshToken: true,
        persistSession: true,
        detectSessionInUrl: false,
      },
    })
  : null;

function Action({ title, subtitle, icon, onPress, theme }: { title: string; subtitle: string; icon: string; onPress: () => void; theme: Theme }) {
  return <TouchableOpacity accessibilityRole="button" onPress={onPress} style={[styles.action, { backgroundColor: theme.panel, borderColor: theme.line }]}>
    <View style={[styles.actionIcon, { backgroundColor: theme.panel2 }]}><Text style={[styles.iconText, { color: theme.teal }]}>{icon}</Text></View>
    <View style={styles.actionCopy}><Text style={[styles.actionTitle, { color: theme.text }]}>{title}</Text><Text style={[styles.small, { color: theme.muted }]}>{subtitle}</Text></View>
    <Text style={[styles.chevron, { color: theme.muted }]}>›</Text>
  </TouchableOpacity>;
}

export default function App() {
  const [tab, setTab] = useState<Tab>("Home");
  const [night, setNight] = useState(true);
  const [notice, setNotice] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<StaffProfile | null>(null);
  const [checking, setChecking] = useState(true);
  const [signingIn, setSigningIn] = useState(false);
  const [accessState, setAccessState] = useState<"signed_out" | "approved" | "pending" | "inactive" | "error">("signed_out");
  const [authMessage, setAuthMessage] = useState("");
  const theme = night ? dark : light;
  const tabs: Tab[] = ["Home", "Attendance", "My Requests", "Profile"];
  const greeting = useMemo(() => {
    const hour = new Date().getHours();
    return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
  }, []);

  async function checkStaffAccess(currentSession: Session) {
    if (!supabase) return;
    setChecking(true);
    const { data, error } = await supabase.from("staff_profiles")
      .select("user_id,display_name,role,employee_id,is_active,mobile_access_approved")
      .eq("user_id", currentSession.user.id).maybeSingle();
    if (error || !data) {
      setProfile(null); setAccessState("error");
      setAuthMessage(error?.message ?? "This login is not linked to a hospital staff profile.");
    } else if (!data.is_active) {
      setProfile(data); setAccessState("inactive");
      setAuthMessage("Your hospital account is inactive. Please contact the owner.");
    } else if (!data.mobile_access_approved) {
      setProfile(data); setAccessState("pending");
      setAuthMessage("Your account is waiting for one-time mobile approval from the hospital owner.");
    } else {
      setProfile(data); setAccessState("approved"); setAuthMessage("");
    }
    setChecking(false);
  }

  useEffect(() => {
    if (!supabase) { setChecking(false); setAccessState("error"); setAuthMessage("App setup is incomplete. Supabase environment settings are required."); return; }
    let alive = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      if (data.session) void checkStaffAccess(data.session);
      else setChecking(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return;
      setSession(nextSession);
      if (nextSession) {
        // Defer profile lookup until the auth callback releases its internal lock.
        Promise.resolve().then(() => { if (alive) void checkStaffAccess(nextSession); });
      } else {
        setProfile(null); setAccessState("signed_out"); setChecking(false);
      }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); };
  }, []);

  async function signIn() {
    if (!supabase) return;
    const value = identifier.trim().toLowerCase();
    if (!value || !password) { setAuthMessage("Enter your username and password."); return; }
    const email = value.includes("@") ? value : value + "@staff.achadmin.invalid";
    setSigningIn(true); setAuthMessage("");
    const { data, error } = await supabase.auth.signInWithPassword({ email, password });
    setSigningIn(false);
    if (error) { setAuthMessage("Login failed. Check your username and password."); return; }
    setPassword("");
    if (data.session) await checkStaffAccess(data.session);
  }

  async function signOut() {
    if (!supabase) return;
    await supabase.auth.signOut();
    setProfile(null); setSession(null); setAccessState("signed_out"); setTab("Home");
  }

  const go = (next: Tab) => { setTab(next); setNotice(""); };
  const info = (message: string) => setNotice(message);

  if (checking) return <SafeAreaView style={[styles.safe, styles.center, { backgroundColor: theme.bg }]}><ActivityIndicator color={theme.teal} /><Text style={[styles.small, { color: theme.muted, marginTop: 12 }]}>Checking staff access…</Text></SafeAreaView>;

  if (!session || accessState !== "approved") return <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
    <StatusBar barStyle={night ? "light-content" : "dark-content"} backgroundColor={theme.bg} />
    <View style={styles.header}>
      <View><Text style={[styles.brand, { color: theme.teal }]}>ATHARVA</Text><Text style={[styles.brandSub, { color: theme.muted }]}>CHEST HOSPITAL · STAFF</Text></View>
      <TouchableOpacity onPress={() => setNight(!night)} style={[styles.themeButton, { borderColor: theme.line }]}><Text style={{ color: theme.text }}>{night ? "☀" : "☾"}</Text></TouchableOpacity>
    </View>
    <View style={styles.authWrap}>
      <View style={[styles.authCard, { backgroundColor: theme.panel, borderColor: theme.line }]}>
        <Text style={[styles.eyebrow, { color: theme.teal }]}>{accessState === "pending" ? "OWNER APPROVAL REQUIRED" : accessState === "inactive" ? "ACCOUNT INACTIVE" : "STAFF SIGN IN"}</Text>
        <Text style={[styles.heading, { color: theme.text }]}>{accessState === "pending" ? "Almost there." : accessState === "inactive" ? "Access paused." : "Welcome to Atharva."}</Text>
        <Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>{accessState === "pending" ? "Your owner must approve this staff account once before mobile access is enabled." : accessState === "inactive" ? authMessage : "Sign in with the username and password created by your hospital owner."}</Text>
        {(!session || accessState === "error") && <>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Username</Text>
          <TextInput value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} placeholder="Enter your username" placeholderTextColor={theme.muted} style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.bg }]} />
          <Text style={[styles.fieldLabel, { color: theme.text, marginTop: 14 }]}>Password</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter your password" placeholderTextColor={theme.muted} style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.bg }]} />
          <TouchableOpacity disabled={signingIn} onPress={() => void signIn()} style={[styles.primary, { backgroundColor: theme.teal, opacity: signingIn ? 0.6 : 1 }]}><Text style={styles.primaryText}>{signingIn ? "Signing in…" : "Sign in securely"}</Text></TouchableOpacity>
        </>}
        {accessState === "pending" && <TouchableOpacity onPress={() => session && void checkStaffAccess(session)} style={[styles.primary, { backgroundColor: theme.teal }]}><Text style={styles.primaryText}>Check approval status</Text></TouchableOpacity>}
        {!!authMessage && accessState !== "inactive" && <Text style={[styles.small, { color: "#e6a36c", marginTop: 14 }]}>{authMessage}</Text>}
        {session && <TouchableOpacity onPress={() => void signOut()} style={[styles.secondary, { borderColor: theme.line }]}><Text style={[styles.secondaryText, { color: theme.text }]}>Sign out</Text></TouchableOpacity>}
      </View>
    </View>
  </SafeAreaView>;

  return <SafeAreaView style={[styles.safe, { backgroundColor: theme.bg }]}>
    <StatusBar barStyle={night ? "light-content" : "dark-content"} backgroundColor={theme.bg} />
    <View style={styles.header}>
      <View><Text style={[styles.brand, { color: theme.teal }]}>ATHARVA</Text><Text style={[styles.brandSub, { color: theme.muted }]}>CHEST HOSPITAL · STAFF</Text></View>
      <TouchableOpacity onPress={() => setNight(!night)} style={[styles.themeButton, { borderColor: theme.line }]}><Text style={{ color: theme.text }}>{night ? "☀" : "☾"}</Text></TouchableOpacity>
    </View>
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {tab === "Home" && <>
        <Text style={[styles.eyebrow, { color: theme.muted }]}>{greeting}</Text>
        <Text style={[styles.heading, { color: theme.text }]}>{profile?.display_name ? "Hello, " + profile.display_name.split(" ")[0] + "." : "Your workday, made simple."}</Text>
        <View style={[styles.attendanceCard, { backgroundColor: theme.panel, borderColor: theme.line }]}>
          <View style={styles.cardTop}><View><Text style={[styles.cardLabel, { color: theme.muted }]}>TODAY'S ATTENDANCE</Text><Text style={[styles.cardValue, { color: theme.text }]}>Not marked yet</Text></View><Text style={[styles.liveDot, { color: theme.teal }]}>●</Text></View>
          <Text style={[styles.small, { color: theme.muted, marginTop: 8 }]}>Your attendance status will update after check-in is connected.</Text>
          <TouchableOpacity onPress={() => go("Attendance")} style={[styles.primary, { backgroundColor: theme.teal }]}><Text style={styles.primaryText}>Mark attendance  →</Text></TouchableOpacity>
        </View>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Quick actions</Text>
        <Action title="Request leave" subtitle="Apply for a day off" icon="◷" theme={theme} onPress={() => go("My Requests")} />
        <Action title="Request overtime" subtitle="Submit extra duty hours" icon="＋" theme={theme} onPress={() => go("My Requests")} />
        <Action title="Report a problem" subtitle="Tell the right team what needs fixing" icon="!" theme={theme} onPress={() => go("My Requests")} />
        <Action title="Request supplies" subtitle="Ask for items your department needs" icon="▤" theme={theme} onPress={() => go("My Requests")} />
      </>}
      {tab === "Attendance" && <>
        <Text style={[styles.heading, { color: theme.text }]}>Attendance</Text>
        <Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>A clear record of your shift, every day.</Text>
        <View style={[styles.attendanceCard, { backgroundColor: theme.panel, borderColor: theme.line }]}>
          <Text style={[styles.cardLabel, { color: theme.muted }]}>TODAY</Text><Text style={[styles.cardValue, { color: theme.text }]}>Attendance setup pending</Text>
          <Text style={[styles.small, { color: theme.muted, marginTop: 8 }]}>Check-in will be enabled after the hospital's attendance method and shift rules are connected.</Text>
          <TouchableOpacity onPress={() => info("Attendance is not enabled yet. The check-in method and server-side attendance rules must be configured first.")} style={[styles.primary, { backgroundColor: theme.teal }]}><Text style={styles.primaryText}>Check-in setup pending</Text></TouchableOpacity>
        </View>
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Attendance history</Text>
        <View style={[styles.empty, { borderColor: theme.line }]}><Text style={[styles.small, { color: theme.muted }]}>Your attendance history will appear here after integration.</Text></View>
      </>}
      {tab === "My Requests" && <>
        <Text style={[styles.heading, { color: theme.text }]}>My requests</Text><Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>Ask for what you need and follow its progress.</Text>
        <Action title="Leave request" subtitle="Choose dates and add a reason" icon="◷" theme={theme} onPress={() => info("Leave request form is part of the next workflow build.")} />
        <Action title="Overtime request" subtitle="Record extra duty hours" icon="＋" theme={theme} onPress={() => info("Overtime request form is part of the next workflow build.")} />
        <Action title="Report a hospital problem" subtitle="Equipment, safety, maintenance and more" icon="!" theme={theme} onPress={() => info("Problem reporting form is part of the next workflow build.")} />
        <Action title="Supply request" subtitle="Request stock for your department" icon="▤" theme={theme} onPress={() => info("Supply request form is part of the next workflow build.")} />
        <Text style={[styles.sectionTitle, { color: theme.text }]}>Request history</Text>
        <View style={[styles.empty, { borderColor: theme.line }]}><Text style={[styles.small, { color: theme.muted }]}>Your submitted requests and their status will appear here.</Text></View>
      </>}
      {tab === "Profile" && <>
        <Text style={[styles.heading, { color: theme.text }]}>Profile</Text><Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>Your staff account and app settings.</Text>
        <View style={[styles.profileCard, { backgroundColor: theme.panel, borderColor: theme.line }]}><View style={[styles.avatar, { backgroundColor: theme.panel2 }]}><Text style={{ color: theme.teal, fontSize: 23 }}>{profile?.display_name?.slice(0, 1) ?? "A"}</Text></View><View><Text style={[styles.actionTitle, { color: theme.text }]}>{profile?.display_name ?? "Staff member"}</Text><Text style={[styles.small, { color: theme.muted }]}>{profile?.role ?? "Staff"}</Text></View></View>
        <Action title="Appearance" subtitle={night ? "Night mode is on" : "Normal mode is on"} icon="◐" theme={theme} onPress={() => setNight(!night)} />
        <Action title="Mobile access approved" subtitle="Your owner has approved this device account" icon="✓" theme={theme} onPress={() => info("Mobile access approval is managed by the owner in User Management.")} />
        <Action title="Sign out" subtitle="End this session securely" icon="↪" theme={theme} onPress={() => void signOut()} />
      </>}
      {!!notice && <View style={[styles.notice, { backgroundColor: theme.panel2 }]}><Text style={[styles.small, { color: theme.text }]}>{notice}</Text></View>}
    </ScrollView>
    <View style={[styles.nav, { backgroundColor: theme.panel, borderColor: theme.line }]}>
      {tabs.map(item => <TouchableOpacity key={item} onPress={() => go(item)} style={styles.navItem}>
        <Text style={[styles.navIcon, { color: tab === item ? theme.teal : theme.muted }]}>{item === "Home" ? "⌂" : item === "Attendance" ? "◷" : item === "My Requests" ? "▤" : "○"}</Text>
        <Text style={[styles.navText, { color: tab === item ? theme.teal : theme.muted, fontWeight: tab === item ? "700" : "500" }]}>{item}</Text>
      </TouchableOpacity>)}
    </View>
  </SafeAreaView>;
}

const styles = StyleSheet.create({
  safe: { flex: 1 }, center: { justifyContent: "center", alignItems: "center" },
  header: { paddingHorizontal: 22, paddingTop: 12, paddingBottom: 14, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  brand: { fontSize: 16, fontWeight: "900", letterSpacing: 2 }, brandSub: { fontSize: 9, letterSpacing: 1.3, marginTop: 3, fontWeight: "700" },
  themeButton: { width: 38, height: 38, borderWidth: 1, borderRadius: 13, alignItems: "center", justifyContent: "center" },
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 28 }, eyebrow: { fontSize: 13, fontWeight: "600", marginBottom: 6 },
  heading: { fontSize: 26, lineHeight: 32, fontWeight: "800", marginBottom: 20, letterSpacing: -0.5 },
  attendanceCard: { borderWidth: 1, borderRadius: 22, padding: 18, marginBottom: 25 }, cardTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "flex-start" },
  cardLabel: { fontSize: 10, fontWeight: "800", letterSpacing: 1.1 }, cardValue: { fontSize: 21, fontWeight: "800", marginTop: 8 }, liveDot: { fontSize: 14 },
  small: { fontSize: 12, lineHeight: 18 }, primary: { minHeight: 48, borderRadius: 14, justifyContent: "center", alignItems: "center", marginTop: 18 },
  primaryText: { color: "#09211f", fontSize: 14, fontWeight: "800" }, secondary: { minHeight: 46, borderRadius: 14, borderWidth: 1, justifyContent: "center", alignItems: "center", marginTop: 12 },
  secondaryText: { fontSize: 13, fontWeight: "700" }, sectionTitle: { fontSize: 16, fontWeight: "800", marginBottom: 12, marginTop: 2 },
  action: { minHeight: 72, borderWidth: 1, borderRadius: 17, paddingHorizontal: 13, paddingVertical: 12, flexDirection: "row", alignItems: "center", marginBottom: 10 },
  actionIcon: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" }, iconText: { fontSize: 21, fontWeight: "800" },
  actionCopy: { flex: 1, marginLeft: 12 }, actionTitle: { fontSize: 14, fontWeight: "800", marginBottom: 3 }, chevron: { fontSize: 25, marginLeft: 8 },
  empty: { borderWidth: 1, borderStyle: "dashed", borderRadius: 16, padding: 18, alignItems: "center" }, profileCard: { borderWidth: 1, borderRadius: 18, padding: 16, flexDirection: "row", alignItems: "center", marginBottom: 16 },
  avatar: { width: 48, height: 48, borderRadius: 16, alignItems: "center", justifyContent: "center", marginRight: 13 }, notice: { padding: 14, borderRadius: 14, marginTop: 12, marginBottom: 12 },
  nav: { borderTopWidth: 1, paddingTop: 10, paddingBottom: 8, paddingHorizontal: 6, flexDirection: "row", justifyContent: "space-around" }, navItem: { flex: 1, alignItems: "center", justifyContent: "center", minHeight: 48 },
  navIcon: { fontSize: 20, marginBottom: 2 }, navText: { fontSize: 10 },
  authWrap: { flex: 1, justifyContent: "center", paddingHorizontal: 20, paddingBottom: 30 },
  authCard: { borderWidth: 1, borderRadius: 22, padding: 20 }, fieldLabel: { fontSize: 12, fontWeight: "700", marginBottom: 7 },
  input: { borderWidth: 1, borderRadius: 13, minHeight: 48, paddingHorizontal: 13, fontSize: 14 }
});
