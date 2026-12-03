"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/browser";
import styles from "./user-management.module.css";

type StaffRole = "admin" | "reception" | "billing" | "hr" | "facilities" | "clinical" | "staff";
type EmployeeOption = { id: string; employee_number: string; full_name: string; department_name: string | null };
type StaffUser = {
  user_id: string;
  display_name: string;
  username: string | null;
  role: string;
  staff_app_role: string | null;
  web_access_enabled: boolean;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
  email: string | null;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
};

const staffAppRoleOptions = [{value:"reception",label:"Reception staff"},{value:"nursing",label:"Nursing staff"},{value:"clinical",label:"Doctor / Clinical staff"},{value:"billing",label:"Billing staff"},{value:"hr",label:"HR staff"},{value:"facilities",label:"Facilities staff"},{value:"general",label:"General staff"}];

const roleOptions: { value: StaffRole; label: string; description: string; modules: string[] }[] = [
  { value: "admin", label: "Administrator", description: "Broad operational access except owner control", modules: ["Reception", "Admissions", "Billing", "Employees", "Payroll", "Facilities", "Hospital settings"] },
  { value: "reception", label: "Receptionist", description: "Front desk and patient registration", modules: ["Reception", "Patient search", "OPD registration", "Admissions", "Billing and payments", "Escalations"] },
  { value: "billing", label: "Billing staff", description: "Billing and payment operations", modules: ["Patients", "OPD", "Admissions", "Billing", "Payments", "Tariff lookup"] },
  { value: "hr", label: "HR manager", description: "People operations and payroll", modules: ["Employees", "Attendance", "Leave", "Payroll", "Departments", "Escalations", "Supply requests"] },
  { value: "facilities", label: "Facilities staff", description: "Hospital facilities and operational requests", modules: ["Wards and beds", "Equipment", "Inventory", "Escalations", "Supply requests"] },
  { value: "clinical", label: "Clinical staff", description: "Patient care workflows", modules: ["Patients", "OPD", "Admissions", "Ward and bed lookup", "Escalations"] },
  { value: "staff", label: "General staff", description: "Limited staff access", modules: ["Department lookup", "Hospital information lookup"] },
];

async function invokeManager(body: Record<string, unknown>) {
  const { data, error } = await createClient().functions.invoke("manage-staff-access", { body });
  if (error) throw new Error(error.message);
  if (data?.error) throw new Error(String(data.error));
  return data as { users?: StaffUser[]; message?: string; userId?: string };
}

export default function UserManagement() {
  const [users, setUsers] = useState<StaffUser[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showCreate, setShowCreate] = useState(false);
  const [resetUserId, setResetUserId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [staffRoleDrafts, setStaffRoleDrafts] = useState<Record<string, string>>({});
  const [webRoleDrafts, setWebRoleDrafts] = useState<Record<string, StaffRole>>({});
  const [webAccessDrafts, setWebAccessDrafts] = useState<Record<string, boolean>>({});
  const [activeDrafts, setActiveDrafts] = useState<Record<string, boolean>>({});
  const [geofenceBusy, setGeofenceBusy] = useState(false);
  const [geofenceRadius, setGeofenceRadius] = useState("100");
  const [geofenceNotice, setGeofenceNotice] = useState("");
  const [employeeOptions, setEmployeeOptions] = useState<EmployeeOption[]>([]);
  const [employeeDrafts, setEmployeeDrafts] = useState<Record<string, string>>({});
  const [selfieReviews, setSelfieReviews] = useState<Array<{id:string;staff_user_id:string;employee_id:string;staff_name:string;action:string;selfie_path:string;latitude:number;longitude:number;accuracy_meters:number;distance_meters:number;requested_at:string;status:string;previewUrl?:string}>>([]);
  const [reviewBusyId, setReviewBusyId] = useState<string | null>(null);
  const [reviewReason, setReviewReason] = useState<Record<string,string>>({});

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const result = await invokeManager({ action: "list" });
      const rows = result.users ?? [];
      const { data: employees, error: employeeError } = await createClient().from("employees").select("id,employee_number,full_name,department_name").eq("employment_status", "active").order("full_name");
      if (employeeError) throw employeeError;
      setEmployeeOptions((employees ?? []) as EmployeeOption[]);
      setUsers(rows);
      setStaffRoleDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.staff_app_role ?? "general"])));
      setWebRoleDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.role as StaffRole])));
      setWebAccessDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.web_access_enabled])));
      setActiveDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.is_active])));
      setEmployeeDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.employee_id ?? ""])));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load staff accounts.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  const loadSelfieReviews = useCallback(async () => {
    const client = createClient();
    // Some dashboard tests intentionally provide a minimal Supabase mock.
    if (typeof client.from !== "function") return;
    const { data, error: requestError } = await client.from("staff_selfie_attendance_requests")
      .select("id,staff_user_id,employee_id,staff_name,action,selfie_path,latitude,longitude,accuracy_meters,distance_meters,requested_at,status")
      .eq("status", "Pending").order("requested_at", { ascending: true });
    if (requestError) { setError(requestError.message); return; }
    const rows = await Promise.all((data ?? []).map(async (item: { id: string; staff_user_id: string; employee_id: string; staff_name: string; action: string; selfie_path: string; latitude: number; longitude: number; accuracy_meters: number; distance_meters: number; requested_at: string; status: string }) => {
      const { data: signed } = await client.storage.from("staff-attendance-selfies").createSignedUrl(item.selfie_path, 300);
      return { ...item, previewUrl: signed?.signedUrl };
    }));
    setSelfieReviews(rows as typeof selfieReviews);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); void loadSelfieReviews(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load, loadSelfieReviews]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((user) => `${user.display_name} ${user.username ?? ""} ${user.email ?? ""} ${user.role}`.toLowerCase().includes(q));
  }, [search, users]);

  const activeCount = users.filter((user) => user.is_active).length;
  const inactiveCount = users.length - activeCount;

  async function createStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); const form = event.currentTarget; const data = new FormData(form);
    const employeeId = String(data.get("employeeId") ?? ""), username = String(data.get("username") ?? "").trim().toLowerCase();
    const password = String(data.get("password") ?? ""), staffAppRole = String(data.get("staffAppRole") ?? "general");
    const webAccessEnabled = data.get("webAccessEnabled") === "on", webRole = String(data.get("webRole") ?? "staff") as StaffRole;
    setIsSaving(true); setError(""); setNotice("");
    try { const result = await invokeManager({ action:"create", employeeId, username, password, staffAppRole, webAccessEnabled, webRole });
      setNotice(result.message ?? "Staff account created."); form.reset(); setShowCreate(false); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to create staff account."); }
    finally { setIsSaving(false); }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>, user: StaffUser) {
    event.preventDefault();
    const form = event.currentTarget;
    const password = String(new FormData(form).get("password") ?? "");
    setIsSaving(true); setError(""); setNotice("");
    try {
      const result = await invokeManager({ action: "reset_password", userId: user.user_id, password });
      setNotice(result.message ?? "Staff password reset.");
      form.reset(); setResetUserId(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to reset this password.");
    } finally { setIsSaving(false); }
  }


  async function captureHospitalGeofence() {
    setGeofenceBusy(true); setGeofenceNotice(""); setError("");
    try {
      if (!navigator.geolocation) throw new Error("This browser does not support GPS location.");
      const radius = Number(geofenceRadius);
      if (!Number.isInteger(radius) || radius < 25 || radius > 1000) throw new Error("Enter a radius from 25 to 1000 metres.");
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 25000, maximumAge: 0 });
      });
      if (!Number.isFinite(position.coords.accuracy) || position.coords.accuracy > 100) {
        throw new Error("GPS accuracy is too low. Stand outdoors at the hospital and try again.");
      }
      const { error: saveError } = await createClient().rpc("owner_set_staff_mobile_geofence", {
        p_latitude: position.coords.latitude,
        p_longitude: position.coords.longitude,
        p_radius_meters: radius,
      });
      if (saveError) throw saveError;
      setGeofenceNotice(`Hospital attendance boundary saved (±${radius} metres). Staff must be inside this area to check in or out.`);
    } catch (err) {
      const geoError = err && typeof err === "object" && "code" in err ? err as GeolocationPositionError : null;
      const message = geoError
        ? geoError.code === geoError.PERMISSION_DENIED ? "Allow location access in your browser settings and try again." : "Could not get a reliable GPS fix. Try outdoors at the hospital."
        : err instanceof Error ? err.message : "Could not save the hospital location.";
      setError(message);
    } finally { setGeofenceBusy(false); }
  }

  async function reviewSelfieAttendance(id: string, decision: "approve" | "reject") {
    setReviewBusyId(id); setError(""); setNotice("");
    try {
      const { error: reviewError } = await createClient().rpc("owner_review_staff_selfie_attendance", {
        p_request_id: id, p_decision: decision, p_rejection_reason: reviewReason[id] ?? "",
      });
      if (reviewError) throw reviewError;
      setNotice(decision === "approve" ? "Selfie attendance approved and added to attendance records." : "Selfie attendance rejected.");
      await loadSelfieReviews();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to review selfie attendance.");
    } finally { setReviewBusyId(null); }
  }

  async function saveLegacyEmployeeLink(user: StaffUser) {
    const employeeId = employeeDrafts[user.user_id] ?? "";
    if (!employeeId || user.employee_id) return;
    setIsSaving(true); setError(""); setNotice("");
    try {
      const result = await invokeManager({ action: "link_employee", userId: user.user_id, employeeId });
      setNotice(result.message ?? "Employee record linked."); await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Unable to link employee record."); }
    finally { setIsSaving(false); }
  }

  async function saveAccess(user: StaffUser) {
    const staffAppRole=staffRoleDrafts[user.user_id]??user.staff_app_role??"general";
    const webAccessEnabled=webAccessDrafts[user.user_id]??user.web_access_enabled;
    const webRole=webRoleDrafts[user.user_id]??(user.role as StaffRole);
    const isActive=activeDrafts[user.user_id]??user.is_active;
    setIsSaving(true);setError("");setNotice("");
    try { const result=await invokeManager({action:"update",userId:user.user_id,staffAppRole,webAccessEnabled,webRole,isActive});
      setNotice(result.message??"Staff access updated.");await load();
    } catch(err){setError(err instanceof Error?err.message:"Unable to update staff access.");}
    finally{setIsSaving(false);}
  }

  return (
    <div className={styles.page} aria-busy={isLoading}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>ACCESS & SECURITY</span>
          <h1>User Management</h1>
          <p>Create staff usernames and passwords, assign roles, and manage access.</p>
        </div>
        <button className={styles.primaryButton} type="button" onClick={() => { setShowCreate((v) => !v); setError(""); }}>
          {showCreate ? "Close form" : "Create staff account"}
        </button>
      </header>

      <div className={styles.stats}>
        <article><strong>{users.length}</strong><span>Total accounts</span></article>
        <article><strong>{activeCount}</strong><span>Active access</span></article>
        <article><strong>{inactiveCount}</strong><span>Access suspended</span></article>
      </div>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      {showCreate && (
        <form className={styles.formCard} onSubmit={createStaff}>
          <h2>Create employee login</h2>
          <div className={styles.formGrid}>
            <label>Employee Directory record<select name="employeeId" required defaultValue=""><option value="" disabled>Select an active employee</option>{employeeOptions.map((employee)=><option key={employee.id} value={employee.id}>{employee.employee_number} · {employee.full_name}{employee.department_name?" · "+employee.department_name:""}</option>)}</select></label>
            <label>Username<input name="username" required minLength={3} maxLength={30} pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{2,29}" placeholder="e.g. nurse01" autoComplete="off" /></label>
            <label>Initial password<input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" placeholder="At least 12 characters" /></label>
            <label>Staff App role<select name="staffAppRole" defaultValue="general">{staffAppRoleOptions.map((role)=><option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
            <label className={styles.toggle}><input type="checkbox" name="webAccessEnabled" /> Also allow Web App access</label>
            <label>Web App role<select name="webRole" defaultValue="staff">{roleOptions.map((role)=><option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
          </div>
          <p className={styles.helper}>Every active account receives Staff App access automatically. Web App access is optional. The selected Employee Directory record is used for attendance and requests.</p>
          <div className={styles.actions}><button className={styles.primaryButton} disabled={isSaving} type="submit">{isSaving?"Creating…":"Create account"}</button><button className={styles.secondaryButton} type="button" onClick={()=>setShowCreate(false)}>Cancel</button></div>
        </form>
      )}

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><h2>Staff accounts</h2><p>Change roles, suspend access, or set a new password.</p></div>
          <input className={styles.search} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search name, username or role" aria-label="Search staff accounts" />
        </div>
        {isLoading ? <p className={styles.empty}>Loading accounts…</p> : filteredUsers.length ? (
          <div className={styles.userList}>
            {filteredUsers.map((user) => {
              const isOwner = user.role === "owner";
              return (
                <article className={styles.userCard} key={user.user_id}>
                  <div className={styles.identity}>
                    <span className={styles.avatar}>{user.display_name?.slice(0, 1)?.toUpperCase() || "S"}</span>
                    <div><strong>{user.display_name || "Staff account"}</strong><span>{user.username ? `@${user.username}` : (user.email || "Existing account")}</span><small>{user.is_active ? "Access active" : "Access suspended"}{user.last_sign_in_at ? ` · Last login ${new Date(user.last_sign_in_at).toLocaleDateString("en-IN")}` : ""}</small></div>
                  </div>
                  <div className={styles.controls}>
                    <label>Staff App role<select disabled={isOwner} value={staffRoleDrafts[user.user_id]??user.staff_app_role??"general"} onChange={(event)=>setStaffRoleDrafts((current)=>({...current,[user.user_id]:event.target.value}))}>{staffAppRoleOptions.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    <label className={styles.toggle}><input type="checkbox" disabled={isOwner} checked={activeDrafts[user.user_id]??user.is_active} onChange={(event)=>setActiveDrafts((current)=>({...current,[user.user_id]:event.target.checked}))}/> Account active</label>
                    <label className={styles.toggle}><input type="checkbox" disabled={isOwner} checked={webAccessDrafts[user.user_id]??user.web_access_enabled} onChange={(event)=>setWebAccessDrafts((current)=>({...current,[user.user_id]:event.target.checked}))}/> Web App access</label>
                    {(webAccessDrafts[user.user_id]??user.web_access_enabled)&&<label>Web App role<select disabled={isOwner} value={webRoleDrafts[user.user_id]??(user.role as StaffRole)} onChange={(event)=>setWebRoleDrafts((current)=>({...current,[user.user_id]:event.target.value as StaffRole}))}>{roleOptions.map((option)=><option key={option.value} value={option.value}>{option.label}</option>)}</select></label>}
                    {user.employee_id ? <div><small>Employee: {employeeOptions.find((item)=>item.id===user.employee_id)?.full_name ?? "Linked employee"}</small></div> : <label>Link existing account to employee<select value={employeeDrafts[user.user_id] ?? ""} onChange={(event)=>setEmployeeDrafts((current)=>({...current,[user.user_id]:event.target.value}))}><option value="">Select employee</option>{employeeOptions.map((employee)=><option key={employee.id} value={employee.id}>{employee.employee_number} · {employee.full_name}</option>)}</select><button className={styles.secondaryButton} type="button" disabled={isSaving || !employeeDrafts[user.user_id]} onClick={()=>void saveLegacyEmployeeLink(user)}>Link employee record</button></label>}
                    <div className={styles.actions}>
                      {!isOwner&&<button className={styles.secondaryButton} disabled={isSaving||((staffRoleDrafts[user.user_id]??user.staff_app_role??"general")===(user.staff_app_role??"general")&&(webAccessDrafts[user.user_id]??user.web_access_enabled)===user.web_access_enabled&&(webRoleDrafts[user.user_id]??user.role)===user.role&&(activeDrafts[user.user_id]??user.is_active)===user.is_active)} type="button" onClick={()=>void saveAccess(user)}>Save access settings</button>}
                      {!isOwner&&<button className={styles.textButton} disabled={isSaving} type="button" onClick={()=>{setResetUserId(resetUserId===user.user_id?null:user.user_id);setError("");}}>Reset password</button>}
                    </div>
                  </div>
                  {resetUserId === user.user_id && (
                    <form className={styles.resetForm} onSubmit={(event) => void resetPassword(event, user)}>
                      <label>New password<input name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" placeholder="At least 12 characters" /></label>
                      <div className={styles.actions}><button className={styles.primaryButton} disabled={isSaving} type="submit">{isSaving ? "Saving…" : "Set new password"}</button><button className={styles.secondaryButton} type="button" onClick={() => setResetUserId(null)}>Cancel</button></div>
                    </form>
                  )}

                </article>
              );
            })}
          </div>
        ) : <p className={styles.empty}>No staff accounts match your search.</p>}
      </section>

      <section className={styles.panel}>
        <h2>Selfie attendance approvals</h2>
        <p className={styles.panelDescription}>Review selfie fallback requests from staff whose fingerprint or face authentication was unavailable. Approval adds the punch to attendance; rejection does not.</p>
        {selfieReviews.length === 0 ? <p className={styles.empty}>No selfie attendance requests are waiting for approval.</p> : (
          <div className={styles.userList}>
            {selfieReviews.map((request) => (
              <article className={styles.userCard} key={request.id}>
                <div className={styles.identity}>
                  {request.previewUrl ? <img src={request.previewUrl} alt={"Selfie submitted by " + request.staff_name} style={{width:88,height:88,objectFit:"cover",borderRadius:12}} /> : <span className={styles.avatar}>?</span>}
                  <div><strong>{request.staff_name}</strong><span>{request.action === "check_in" ? "Check-in" : "Check-out"} · {new Date(request.requested_at).toLocaleString("en-IN")}</span><small>GPS accuracy ±{Math.round(request.accuracy_meters)}m · {Math.round(request.distance_meters)}m from hospital point</small></div>
                </div>
                <label>Rejection reason (optional)<input value={reviewReason[request.id] ?? ""} onChange={(event) => setReviewReason((current) => ({...current,[request.id]:event.target.value}))} placeholder="Reason if rejecting" maxLength={500} /></label>
                <div className={styles.actions}>
                  <button className={styles.primaryButton} disabled={reviewBusyId === request.id} type="button" onClick={() => void reviewSelfieAttendance(request.id,"approve")}>Approve punch</button>
                  <button className={styles.secondaryButton} disabled={reviewBusyId === request.id} type="button" onClick={() => void reviewSelfieAttendance(request.id,"reject")}>Reject</button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <section className={styles.panel}>
        <h2>Hospital attendance location</h2>
        <p className={styles.panelDescription}>The owner must be physically inside the hospital when saving this location. Staff check-in and check-out will be blocked outside this GPS boundary.</p>
        <div className={styles.formGrid}>
          <label>Attendance radius (metres)<input type="number" min="25" max="1000" step="5" value={geofenceRadius} onChange={(event) => setGeofenceRadius(event.target.value)} /></label>
        </div>
        <p className={styles.helper}>Recommended starting radius: 100 metres. Stand near the main hospital entrance, enable precise location, and capture the GPS point from this device. You can update it later from inside the hospital.</p>
        {geofenceNotice && <p className={styles.notice} role="status">{geofenceNotice}</p>}
        <div className={styles.actions}><button className={styles.primaryButton} type="button" disabled={geofenceBusy} onClick={() => void captureHospitalGeofence()}>{geofenceBusy ? "Getting precise GPS…" : "Capture this hospital location"}</button></div>
      </section>

      <section className={styles.panel}>
        <h2>Role access guide</h2>
        <p className={styles.panelDescription}>Roles use the existing staff profile role and database RLS rules. This screen does not create a second roles or permissions system.</p>
        <div className={styles.roleGrid}>{roleOptions.map((role) => <article key={role.value}><strong>{role.label}</strong><span>{role.description}</span><small>{role.modules.join(" · ")}</small></article>)}</div>
      </section>
    </div>
  );
}
