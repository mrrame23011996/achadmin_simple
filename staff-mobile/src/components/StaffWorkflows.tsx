import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, ScrollView, Text, TextInput, TouchableOpacity, View } from "react-native";
import * as Location from "expo-location";
import * as LocalAuthentication from "expo-local-authentication";
import * as ImagePicker from "expo-image-picker";
import type { SupabaseClient } from "@supabase/supabase-js";

type Tab = "Attendance" | "My Requests";
type Theme = { bg: string; panel: string; panel2: string; text: string; muted: string; teal: string; line: string };
type Profile = { user_id: string; display_name: string; role: string; employee_id: string | null; is_active: boolean; mobile_access_approved: boolean };
type Item = { id: string; name: string; unit: string };
type RequestKind = "leave" | "overtime" | "problem" | "supply";
const inputKeys = ["date", "startDate", "endDate", "startTime", "endTime", "reason", "title", "description", "location", "quantity"] as const;

export default function StaffWorkflows({ tab, supabase, profile, theme, onNotice }: {
  tab: Tab; supabase: SupabaseClient; profile: Profile; theme: Theme; onNotice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [geofence, setGeofence] = useState<{enabled:boolean; radius_meters:number; latitude:number|null; longitude:number|null} | null>(null);
  const [attendance, setAttendance] = useState<any>(null);
  const [history, setHistory] = useState<any>({leave:[],overtime:[],supplies:[],problems:[]});
  const [inventory, setInventory] = useState<Item[]>([]);
  const [selectedItem, setSelectedItem] = useState("");
  const [kind, setKind] = useState<RequestKind | null>(null);
  const [values, setValues] = useState<Record<string,string>>({});
  const [leaveType, setLeaveType] = useState("Casual");
  const [priority, setPriority] = useState("Medium");
  const [selfieFallbackAction, setSelfieFallbackAction] = useState<"check_in" | "check_out" | null>(null);
  const [selfiePending, setSelfiePending] = useState<any[]>([]);

  const loadAttendance = useCallback(async () => {
    const [f,a] = await Promise.all([
      supabase.rpc("staff_mobile_geofence"),
      supabase.rpc("staff_mobile_attendance_status"),
    ]);
    if (f.error) setMessage(f.error.message);
    else setGeofence(f.data);
    if (a.error) setMessage(a.error.message);
    else setAttendance(a.data);
    const pendingResult = await supabase.rpc("staff_mobile_my_selfie_attendance_requests");
    if (!pendingResult.error) setSelfiePending(pendingResult.data ?? []);
  }, [supabase]);

  const loadRequests = useCallback(async () => {
    const [r,i] = await Promise.all([
      supabase.rpc("staff_mobile_my_requests"),
      supabase.rpc("staff_mobile_inventory_options"),
    ]);
    if (r.error) setMessage(r.error.message); else setHistory(r.data ?? {});
    if (i.error) setMessage(i.error.message); else setInventory((i.data ?? []) as Item[]);
  }, [supabase]);

  useEffect(() => {
    setMessage("");
    if (tab === "Attendance") void loadAttendance();
    else void loadRequests();
  }, [tab, loadAttendance, loadRequests]);

  const submitSelfiePunch = async (action: "check_in" | "check_out") => {
    setBusy(true); setMessage("");
    try {
      const cameraPermission = await ImagePicker.requestCameraPermissionsAsync();
      if (!cameraPermission.granted) throw new Error("Allow camera access to submit a selfie attendance request.");
      const photo = await ImagePicker.launchCameraAsync({ mediaTypes: ["images"], cameraType: ImagePicker.CameraType.front, allowsEditing: false, quality: 0.5, maxWidth: 1280, maxHeight: 1280, exif: false });
      if (photo.canceled || !photo.assets?.[0]) return;
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Allow location access to submit your attendance request.");
      if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on your phone location/GPS and try again.");
      const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest, mayShowUserSettingsDialog: true });
      if (point.coords.accuracy == null || point.coords.accuracy > 100) throw new Error("GPS accuracy is too low. Move to an open area and try again.");
      const response = await fetch(photo.assets[0].uri);
      const fileBuffer = await response.arrayBuffer();
      const path = profile.user_id + "/" + Date.now() + ".jpg";
      const { error: uploadError } = await supabase.storage.from("staff-attendance-selfies").upload(path, fileBuffer, { contentType: "image/jpeg", upsert: false });
      if (uploadError) throw uploadError;
      const { error } = await supabase.rpc("staff_mobile_submit_selfie_attendance", { p_action: action, p_latitude: point.coords.latitude, p_longitude: point.coords.longitude, p_accuracy_meters: point.coords.accuracy, p_selfie_path: path });
      if (error) { await supabase.storage.from("staff-attendance-selfies").remove([path]); throw error; }
      setSelfieFallbackAction(null);
      setMessage("Selfie submitted. Your punch is pending owner approval and is not yet counted as approved attendance.");
      const pending = await supabase.rpc("staff_mobile_my_selfie_attendance_requests");
      if (!pending.error) setSelfiePending(pending.data ?? []);
    } catch (e) { setMessage(e instanceof Error ? e.message : "Selfie attendance request could not be submitted."); }
    finally { setBusy(false); }
  };

  const mark = async (action: "check_in" | "check_out") => {
    setBusy(true); setMessage(""); setSelfieFallbackAction(null);
    try {
      const [hardware, enrolled] = await Promise.all([LocalAuthentication.hasHardwareAsync(), LocalAuthentication.isEnrolledAsync()]);
      if (!hardware || !enrolled) { setSelfieFallbackAction(action); throw new Error("Fingerprint or face authentication is unavailable. You can submit a selfie for owner approval."); }
      const auth = await LocalAuthentication.authenticateAsync({ promptMessage: action === "check_in" ? "Fingerprint or face to check in" : "Fingerprint or face to check out", cancelLabel: "Cancel", disableDeviceFallback: true, biometricsSecurityLevel: "weak", fallbackLabel: "" });
      if (!auth.success) { setSelfieFallbackAction(action); throw new Error("Biometric verification failed or was cancelled. You can submit a selfie for owner approval."); }
      const permission = await Location.requestForegroundPermissionsAsync();
      if (permission.status !== "granted") throw new Error("Allow location access to mark attendance.");
      if (!(await Location.hasServicesEnabledAsync())) throw new Error("Turn on your phone location/GPS and try again.");
      const point = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Highest, mayShowUserSettingsDialog: true });
      if (point.coords.accuracy == null || point.coords.accuracy > 100) throw new Error("GPS accuracy is too low. Move to an open area and try again.");
      const { error } = await supabase.rpc("staff_mobile_mark_attendance", { p_action: action, p_latitude: point.coords.latitude, p_longitude: point.coords.longitude, p_accuracy_meters: point.coords.accuracy });
      if (error) throw error;
      setMessage(action === "check_in" ? "Check-in successful. Biometric and location were verified." : "Check-out successful. Biometric and location were verified.");
      await loadAttendance(); onNotice(action === "check_in" ? "Attendance check-in recorded." : "Attendance check-out recorded.");
    } catch (e) { setMessage(e instanceof Error ? e.message : "Could not mark attendance. Please try again."); }
    finally { setBusy(false); }
  };

  const update = (key: string, value: string) => setValues(old => ({...old,[key]:value}));
  const submit = async () => {
    if (!kind) return;
    setBusy(true); setMessage("");
    try {
      let result: any;
      if (kind === "leave") result = await supabase.rpc("staff_mobile_submit_leave", {
        p_leave_type: leaveType, p_start_date: values.startDate, p_end_date: values.endDate, p_reason: values.reason,
      });
      if (kind === "overtime") result = await supabase.rpc("staff_mobile_submit_overtime", {
        p_overtime_date: values.date, p_start_time: values.startTime, p_end_time: values.endTime, p_reason: values.reason,
      });
      if (kind === "problem") result = await supabase.rpc("staff_mobile_report_problem", {
        p_title: values.title, p_description: values.description, p_location: values.location, p_seriousness: priority,
      });
      if (kind === "supply") result = await supabase.rpc("staff_mobile_submit_supply", {
        p_inventory_item_id: selectedItem, p_quantity: Number(values.quantity), p_reason: values.reason,
      });
      if (result?.error) throw result.error;
      setMessage("Request submitted successfully. It is now pending review.");
      setKind(null); setValues({}); setSelectedItem("");
      await loadRequests();
    } catch (e) { setMessage(e instanceof Error ? e.message : "Request could not be submitted."); }
    finally { setBusy(false); }
  };

  const field = (key: string, label: string, placeholder: string, multiline = false) => (
    <View style={{marginBottom:12}}>
      <Text style={{color:theme.text,fontSize:12,fontWeight:"700",marginBottom:6}}>{label}</Text>
      <TextInput value={values[key] ?? ""} onChangeText={v=>update(key,v)} placeholder={placeholder}
        placeholderTextColor={theme.muted} multiline={multiline} textAlignVertical={multiline?"top":"center"}
        style={{minHeight:multiline?88:48,borderWidth:1,borderColor:theme.line,borderRadius:12,paddingHorizontal:12,paddingVertical:10,color:theme.text,backgroundColor:theme.bg,fontSize:14}} />
    </View>
  );
  const primary = (label: string, onPress: () => void, disabled = false) => (
    <TouchableOpacity disabled={disabled} onPress={onPress} style={{minHeight:48,borderRadius:13,backgroundColor:theme.teal,alignItems:"center",justifyContent:"center",marginTop:10,opacity:disabled?0.5:1}}>
      <Text style={{color:"#09211f",fontWeight:"800"}}>{label}</Text>
    </TouchableOpacity>
  );
  const chip = (label: string, active: boolean, onPress: () => void) => (
    <TouchableOpacity onPress={onPress} style={{paddingHorizontal:13,paddingVertical:10,borderRadius:12,borderWidth:1,borderColor:active?theme.teal:theme.line,backgroundColor:active?theme.panel2:theme.panel,marginRight:8,marginBottom:8}}>
      <Text style={{color:active?theme.teal:theme.text,fontSize:12,fontWeight:"700"}}>{label}</Text>
    </TouchableOpacity>
  );
  const section = (title: string) => <Text style={{fontSize:25,fontWeight:"800",color:theme.text,marginBottom:8}}>{title}</Text>;
  const card = (children: React.ReactNode) => <View style={{backgroundColor:theme.panel,borderWidth:1,borderColor:theme.line,borderRadius:18,padding:16,marginBottom:12}}>{children}</View>;
  const status = (s: string) => <Text style={{color:s==="Approved"?"#2caa83":s==="Declined"?"#dc7777":theme.teal,fontSize:11,fontWeight:"800"}}>{s}</Text>;

  if (tab === "Attendance") return <View>
    {section("Attendance")}
    <Text style={{color:theme.muted,fontSize:12,marginBottom:16}}>Fingerprint or face authentication is required. Phone PIN/password is not accepted. If biometrics fail, submit a selfie for owner approval.</Text>
    {card(<>
      <Text style={{color:theme.muted,fontSize:10,fontWeight:"800",letterSpacing:1}}>HOSPITAL LOCATION CHECK</Text>
      <Text style={{color:theme.text,fontSize:17,fontWeight:"800",marginTop:8}}>{geofence?.enabled ? "Hospital geofence is active" : "Hospital location setup required"}</Text>
      <Text style={{color:theme.muted,fontSize:12,marginTop:6}}>{geofence?.enabled ? "You must be within " + geofence.radius_meters + " metres of the hospital." : "The owner must capture the hospital GPS point in Owner Web App before staff can check in."}</Text>
      {attendance?.check_in_at ? <Text style={{color:theme.text,fontSize:13,marginTop:12}}>Checked in: {new Date(attendance.check_in_at).toLocaleTimeString()}</Text> : null}
      {attendance?.check_out_at ? <Text style={{color:theme.text,fontSize:13,marginTop:6}}>Checked out: {new Date(attendance.check_out_at).toLocaleTimeString()}</Text> : null}
      {primary(attendance?.check_in_at && !attendance?.check_out_at ? "Verify and check out" : "Verify and check in",()=>void mark(attendance?.check_in_at && !attendance?.check_out_at?"check_out":"check_in"),busy || !geofence?.enabled)}
      {busy ? <ActivityIndicator color={theme.teal} style={{marginTop:12}}/> : null}
    </>)}
    {message ? <Text style={{color:"#d99563",fontSize:12,marginBottom:12}}>{message}</Text> : null}
    {selfieFallbackAction ? card(<>
      <Text style={{color:theme.text,fontSize:15,fontWeight:"800"}}>Biometric fallback</Text>
      <Text style={{color:theme.muted,fontSize:12,marginTop:5}}>Take a live selfie instead. The owner must review and approve it before the punch is added to attendance.</Text>
      {primary("Take selfie for owner approval",()=>void submitSelfiePunch(selfieFallbackAction),busy)}
    </>) : null}
    {selfiePending.length ? card(<>
      <Text style={{color:theme.text,fontWeight:"800"}}>Selfie attendance requests</Text>
      {selfiePending.map((request:any)=><Text key={request.id} style={{color:theme.muted,fontSize:12,marginTop:6}}>{request.action==="check_in"?"Check-in":"Check-out"} · {request.status} · {new Date(request.requested_at).toLocaleString()}</Text>)}
    </>) : null}
    <Text style={{color:theme.text,fontSize:16,fontWeight:"800",marginBottom:10}}>Today's record</Text>
    {(Array.isArray(attendance) ? attendance : attendance ? [attendance] : []).map((a:any)=>card(<View key={a.id}>
      <Text style={{color:theme.text,fontWeight:"700"}}>{a.attendance_date} · {a.status}</Text>
      <Text style={{color:theme.muted,fontSize:12,marginTop:4}}>In: {a.check_in_at?new Date(a.check_in_at).toLocaleTimeString():"—"}  Out: {a.check_out_at?new Date(a.check_out_at).toLocaleTimeString():"—"}</Text>
    </View>))}
  </View>;

  return <View>
    {section("My requests")}
    <Text style={{color:theme.muted,fontSize:12,marginBottom:14}}>Submit a request and check its status here.</Text>
    {!kind ? <>
      <View style={{flexDirection:"row",flexWrap:"wrap"}}>
        {chip("Leave",false,()=>setKind("leave"))}
        {chip("Overtime",false,()=>setKind("overtime"))}
        {chip("Report problem",false,()=>setKind("problem"))}
        {chip("Request supplies",false,()=>setKind("supply"))}
      </View>
      {message ? <Text style={{color:"#d99563",fontSize:12,marginVertical:10}}>{message}</Text> : null}
      {(["leave","overtime","problems","supplies"] as const).map(group=>{
        const list=history[group] ?? [];
        return <View key={group} style={{marginTop:12}}>
          <Text style={{color:theme.text,fontSize:15,fontWeight:"800",marginBottom:8}}>{group==="problems"?"Problems":group[0].toUpperCase()+group.slice(1)}</Text>
          {list.length===0 ? <Text style={{color:theme.muted,fontSize:12,marginBottom:6}}>No {group} submitted yet.</Text> : list.map((item:any)=>
            <View key={item.id} style={{backgroundColor:theme.panel,borderColor:theme.line,borderWidth:1,borderRadius:14,padding:12,marginBottom:8}}>
              <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center"}}>
                <Text style={{color:theme.text,fontWeight:"700",flex:1}}>{item.title ?? item.leave_type ?? item.request_number ?? "Overtime request"}</Text>{status(item.status)}
              </View>
              <Text style={{color:theme.muted,fontSize:11,marginTop:5}}>{item.start_date ?? item.overtime_date ?? item.reported_at ?? item.created_at}</Text>
            </View>
          )}
        </View>;
      })}
    </> : card(<>
      <View style={{flexDirection:"row",justifyContent:"space-between",alignItems:"center",marginBottom:14}}>
        <Text style={{color:theme.text,fontSize:18,fontWeight:"800"}}>{kind==="leave"?"Leave request":kind==="overtime"?"Overtime request":kind==="problem"?"Report a problem":"Supply request"}</Text>
        <TouchableOpacity onPress={()=>{setKind(null);setValues({});}}><Text style={{color:theme.teal,fontWeight:"800"}}>Cancel</Text></TouchableOpacity>
      </View>
      {kind==="leave" ? <>
        <Text style={{color:theme.text,fontWeight:"700",fontSize:12,marginBottom:8}}>Leave type</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap"}}>{["Casual","Sick","Earned","Emergency","Other"].map(x=>chip(x,leaveType===x,()=>setLeaveType(x)))}</View>
        {field("startDate","From date (YYYY-MM-DD)","2026-12-10")}
        {field("endDate","To date (YYYY-MM-DD)","2026-12-10")}
        {field("reason","Reason","Briefly explain",true)}
      </> : null}
      {kind==="overtime" ? <>
        {field("date","Date (YYYY-MM-DD)","2026-12-10")}
        {field("startTime","Start time (HH:MM)","18:00")}
        {field("endTime","End time (HH:MM)","20:00")}
        {field("reason","Reason","Why was overtime required?",true)}
      </> : null}
      {kind==="problem" ? <>
        {field("title","Problem title","e.g. AC not working")}
        {field("description","Details","Describe the issue",true)}
        {field("location","Location","e.g. Ward 1, reception")}
        <Text style={{color:theme.text,fontSize:12,fontWeight:"700",marginBottom:8}}>Priority</Text>
        <View style={{flexDirection:"row",flexWrap:"wrap"}}>{["Low","Medium","High","Critical"].map(x=>chip(x,priority===x,()=>setPriority(x)))}</View>
      </> : null}
      {kind==="supply" ? <>
        <Text style={{color:theme.text,fontSize:12,fontWeight:"700",marginBottom:8}}>Choose an item</Text>
        <ScrollView style={{maxHeight:170}} nestedScrollEnabled>
          {inventory.map(item=>chip(item.name+" ("+item.unit+")",selectedItem===item.id,()=>setSelectedItem(item.id)))}
        </ScrollView>
        {field("quantity","Quantity","Enter quantity")}
        {field("reason","Reason","What is it needed for?",true)}
      </> : null}
      {message ? <Text style={{color:"#d99563",fontSize:12,marginTop:8}}>{message}</Text> : null}
      {primary(busy?"Submitting…":"Submit request",()=>void submit(),busy || (kind==="supply"&&!selectedItem))}
    </>)}
  </View>;
}
