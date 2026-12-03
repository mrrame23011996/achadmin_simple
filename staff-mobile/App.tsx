import React, { useEffect, useMemo, useState } from "react";
import { AppState, Platform, SafeAreaView, ScrollView, StatusBar, StyleSheet, Text, TextInput, TouchableOpacity, View, ActivityIndicator } from "react-native";
import * as SecureStore from "expo-secure-store";
import StaffWorkflows from "./src/components/StaffWorkflows";
import { createClient, type SupabaseClient, type Session } from "@supabase/supabase-js";

type Tab = "Home" | "Attendance" | "My Requests" | "Profile";
type Theme = { bg: string; panel: string; panel2: string; text: string; muted: string; teal: string; line: string; };
type StaffProfile = { user_id: string; display_name: string; employee_id: string | null; is_active: boolean; staff_app_role: string; };
const dark: Theme = { bg: "#0b1724", panel: "#152636", panel2: "#1b3454", text: "#e4edf5", muted: "#9aafc1", teal: "#51c9b9", line: "#29445a" };
const light: Theme = { bg: "#f3f7f8", panel: "#ffffff", panel2: "#e7f2f1", text: "#152636", muted: "#607789", teal: "#168f83", line: "#d7e3e7" };
const mobileRequestHeaders: Record<string, string> = {};
const deviceAwareFetch: typeof fetch = (input, init) => {
  const headers = new Headers(init?.headers);
  Object.entries(mobileRequestHeaders).forEach(([key, value]) => headers.set(key, value));
  return fetch(input, { ...init, headers });
};
const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;
const supabase: SupabaseClient | null = supabaseUrl && supabaseAnonKey
  ? createClient(supabaseUrl, supabaseAnonKey, {
      global: { fetch: deviceAwareFetch },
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

  async function getInstallationId() {
    const saved = await SecureStore.getItemAsync("ach_staff_installation_id");
    if (saved) return saved;
    const created = Array.from({ length: 48 }, () => "0123456789abcdef"[Math.floor(Math.random() * 16)]).join("");
    await SecureStore.setItemAsync("ach_staff_installation_id", created);
    return created;
  }

  async function checkStaffAccess(currentSession: Session) {
    if (!supabase) return;
    setChecking(true);
    const { data, error } = await supabase.from("staff_profiles")
      .select("user_id,display_name,staff_app_role,employee_id,is_active")
      .eq("user_id", currentSession.user.id).maybeSingle();
    if (error || !data) {
      setProfile(null); setAccessState("error");
      setAuthMessage(error?.message ?? "This login is not linked to a hospital staff profile.");
    } else if (!data.is_active) {
      setProfile(data); setAccessState("inactive");
      setAuthMessage("Your hospital account is inactive. Please contact the owner.");
    } else if (!data.staff_app_role || !data.employee_id) {
      setProfile(data); setAccessState("error");
      setAuthMessage("Your account is missing a Staff App role or Employee Directory link. Please contact the owner.");
    } else {
      setProfile(data);
      try {
        const installationId = await getInstallationId();
        mobileRequestHeaders["x-ach-device-id"] = installationId;

        const platform = Platform.OS === "ios" || Platform.OS === "android" ? Platform.OS : "other";
        const { data: device, error: deviceError } = await supabase.rpc("staff_mobile_register_device", {
          p_device_id: installationId,
          p_device_name: Platform.OS === "ios" ? "iPhone / iPad" : Platform.OS === "android" ? "Android phone" : "Staff device",
          p_platform: platform,
        });
        if (deviceError) throw deviceError;
        if (device?.status === "Approved") {
          setAccessState("approved"); setAuthMessage("");
        } else {
          setAccessState("pending");
          setAuthMessage(device?.status === "Revoked"
            ? "This phone's access was revoked by the hospital owner. Contact the owner."
            : device?.status === "Rejected"
              ? "The owner rejected this phone. Contact the owner if you need access."
              : "Your phone approval request has been sent to the owner.");
        }
      } catch (deviceError) {
        setAccessState("error");
        setAuthMessage(deviceError instanceof Error ? deviceError.message : "Could not request phone approval.");
      }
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
    const appStateSubscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        void supabase.auth.getSession().then(({ data }) => {
          if (alive && data.session) {
            setSession(data.session);
            void checkStaffAccess(data.session);
          }
        });
      }
    });
    return () => { alive = false; listener.subscription.unsubscribe(); appStateSubscription.remove(); };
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
        <Text style={[styles.eyebrow, { color: theme.teal }]}>{accessState === "pending" ? "PHONE APPROVAL REQUIRED" : accessState === "inactive" ? "ACCOUNT INACTIVE" : "STAFF SIGN IN"}</Text>
        <Text style={[styles.heading, { color: theme.text }]}>{accessState === "pending" ? "Waiting for approval." : accessState === "inactive" ? "Access paused." : "Welcome to Atharva."}</Text>
        <Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>{accessState === "pending" ? "Your device approval request has been sent. Staff features unlock after the owner approves this phone." : accessState === "inactive" ? authMessage : "Sign in with the username and password created by your hospital owner."}</Text>
        {(!session || accessState === "error") && <>
          <Text style={[styles.fieldLabel, { color: theme.text }]}>Username</Text>
          <TextInput value={identifier} onChangeText={setIdentifier} autoCapitalize="none" autoCorrect={false} placeholder="Enter your username" placeholderTextColor={theme.muted} style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.bg }]} />
          <Text style={[styles.fieldLabel, { color: theme.text, marginTop: 14 }]}>Password</Text>
          <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Enter your password" placeholderTextColor={theme.muted} style={[styles.input, { color: theme.text, borderColor: theme.line, backgroundColor: theme.bg }]} />
          <TouchableOpacity disabled={signingIn} onPress={() => void signIn()} style={[styles.primary, { backgroundColor: theme.teal, opacity: signingIn ? 0.6 : 1 }]}><Text style={styles.primaryText}>{signingIn ? "Signing in…" : "Sign in securely"}</Text></TouchableOpacity>
        </>}
        {accessState === "pending" && <TouchableOpacity onPress={() => session && void checkStaffAccess(session)} style={[styles.primary, { backgroundColor: theme.teal }]}><Text style={styles.primaryText}>Refresh approval status</Text></TouchableOpacity>}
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
      {(tab === "Attendance" || tab === "My Requests") && <StaffWorkflows tab={tab} supabase={supabase!} profile={profile!} theme={theme} onNotice={info} />}
      {tab === "Profile" && <>
        <Text style={[styles.heading, { color: theme.text }]}>Profile</Text><Text style={[styles.small, { color: theme.muted, marginBottom: 18 }]}>Your staff account and app settings.</Text>
        <View style={[styles.profileCard, { backgroundColor: theme.panel, borderColor: theme.line }]}><View style={[styles.avatar, { backgroundColor: theme.panel2 }]}><Text style={{ color: theme.teal, fontSize: 23 }}>{profile?.display_name?.slice(0, 1) ?? "A"}</Text></View><View><Text style={[styles.actionTitle, { color: theme.text }]}>{profile?.display_name ?? "Staff member"}</Text><Text style={[styles.small, { color: theme.muted }]}>{profile?.staff_app_role ?? "Staff"}</Text></View></View>
        <Action title="Appearance" subtitle={night ? "Night mode is on" : "Normal mode is on"} icon="◐" theme={theme} onPress={() => setNight(!night)} />
        <Action title="Staff App access active" subtitle="Your owner has created and activated your staff account" icon="✓" theme={theme} onPress={() => info("Staff App access follows your active account and assigned Staff App role.")} />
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
