"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/browser";
import styles from "./user-management.module.css";

type StaffRole = "admin" | "reception" | "billing" | "hr" | "facilities" | "clinical" | "staff";
type StaffUser = {
  user_id: string;
  display_name: string;
  role: string;
  employee_id: string | null;
  is_active: boolean;
  created_at: string;
  email: string;
  email_confirmed_at?: string | null;
  last_sign_in_at?: string | null;
};
type EmployeeOption = { id: string; employee_number: string; full_name: string; email: string | null; job_title: string; department_name: string | null };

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
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [search, setSearch] = useState("");
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [roleDrafts, setRoleDrafts] = useState<Record<string, StaffRole>>({});
  const [activeDrafts, setActiveDrafts] = useState<Record<string, boolean>>({});

  const load = useCallback(async () => {
    setIsLoading(true);
    setError("");
    try {
      const [result, employeeResult] = await Promise.all([
        invokeManager({ action: "list" }),
        createClient().from("employees").select("id,employee_number,full_name,email,job_title,department_name").eq("employment_status", "active").order("full_name"),
      ]);
      if (employeeResult.error) throw employeeResult.error;
      const rows = result.users ?? [];
      setUsers(rows);
      setRoleDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.role as StaffRole])));
      setActiveDrafts(Object.fromEntries(rows.map((user) => [user.user_id, user.is_active])));
      setEmployees((employeeResult.data ?? []) as EmployeeOption[]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to load staff accounts.");
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  const filteredUsers = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return users;
    return users.filter((user) => `${user.display_name} ${user.email} ${user.role}`.toLowerCase().includes(q));
  }, [search, users]);

  const activeCount = users.filter((user) => user.is_active).length;
  const pendingCount = users.filter((user) => !user.email_confirmed_at && user.role !== "owner").length;

  async function inviteStaff(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const displayName = String(data.get("displayName") ?? "").trim();
    const email = String(data.get("email") ?? "").trim();
    const role = String(data.get("role") ?? "staff") as StaffRole;
    const employeeId = String(data.get("employeeId") ?? "") || null;
    setIsSaving(true); setError(""); setNotice("");
    try {
      const result = await invokeManager({ action: "invite", displayName, email, role, employeeId });
      setNotice(result.message ?? "Invitation sent.");
      form.reset(); setShowInvite(false);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send invitation.");
    } finally { setIsSaving(false); }
  }

  async function saveAccess(user: StaffUser) {
    const role = roleDrafts[user.user_id] ?? (user.role as StaffRole);
    const isActive = activeDrafts[user.user_id] ?? user.is_active;
    setIsSaving(true); setError(""); setNotice("");
    try {
      const result = await invokeManager({ action: "update", userId: user.user_id, role, isActive });
      setNotice(result.message ?? "Staff access updated.");
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to update staff access.");
    } finally { setIsSaving(false); }
  }

  async function sendPasswordReset(user: StaffUser) {
    if (!user.email) { setError("This account has no email address."); return; }
    setIsSaving(true); setError(""); setNotice("");
    try {
      const redirectTo = new URL("/auth/callback?type=recovery&next=%2Fauth%2Fupdate-password", window.location.origin).toString();
      const { error: resetError } = await createClient().auth.resetPasswordForEmail(user.email, { redirectTo });
      if (resetError) throw resetError;
      setNotice(`If ${user.email} is registered, password reset instructions have been sent.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to send a password reset email.");
    } finally { setIsSaving(false); }
  }

  return (
    <div className={styles.page} aria-busy={isLoading}>
      <header className={styles.header}>
        <div>
          <span className={styles.eyebrow}>ACCESS & SECURITY</span>
          <h1>User Management</h1>
          <p>Invite hospital staff, assign roles, and control account access.</p>
        </div>
        <button className={styles.primaryButton} type="button" onClick={() => { setShowInvite((v) => !v); setError(""); }}>
          {showInvite ? "Close invitation" : "Invite staff"}
        </button>
      </header>

      <div className={styles.stats}>
        <article><strong>{users.length}</strong><span>Total accounts</span></article>
        <article><strong>{activeCount}</strong><span>Active access</span></article>
        <article><strong>{pendingCount}</strong><span>Awaiting first login</span></article>
      </div>

      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {error && <p className={styles.error} role="alert">{error}</p>}

      {showInvite && (
        <form className={styles.formCard} onSubmit={inviteStaff}>
          <h2>Invite a staff member</h2>
          <div className={styles.formGrid}>
            <label>Staff name<input name="displayName" required maxLength={100} placeholder="Full name" /></label>
            <label>Email address<input name="email" type="email" required placeholder="name@hospital.com" /></label>
            <label>Link employee record<select name="employeeId" defaultValue=""><option value="">No employee link</option>{employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.full_name} · {employee.employee_number}</option>)}</select></label>
            <label>Role<select name="role" defaultValue="staff">{roleOptions.map((role) => <option key={role.value} value={role.value}>{role.label}</option>)}</select></label>
          </div>
          <p className={styles.helper}>Supabase Auth sends the secure invitation email. Staff set their own password through the invitation link.</p>
          <div className={styles.actions}><button className={styles.primaryButton} disabled={isSaving} type="submit">{isSaving ? "Sending…" : "Send invitation"}</button><button className={styles.secondaryButton} type="button" onClick={() => setShowInvite(false)}>Cancel</button></div>
        </form>
      )}

      <section className={styles.panel}>
        <div className={styles.panelHeading}>
          <div><h2>Staff accounts</h2><p>Change roles or suspend access at any time.</p></div>
          <input className={styles.search} value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search staff or email" aria-label="Search staff accounts" />
        </div>
        {isLoading ? <p className={styles.empty}>Loading accounts…</p> : filteredUsers.length ? (
          <div className={styles.userList}>
            {filteredUsers.map((user) => {
              const isOwner = user.role === "owner";
              const role = roleOptions.find((item) => item.value === (roleDrafts[user.user_id] ?? user.role));
              return (
                <article className={styles.userCard} key={user.user_id}>
                  <div className={styles.identity}>
                    <span className={styles.avatar}>{user.display_name?.slice(0, 1)?.toUpperCase() || "S"}</span>
                    <div><strong>{user.display_name || "Staff account"}</strong><span>{user.email || "Email unavailable"}</span><small>{user.email_confirmed_at ? "Invitation accepted" : "Awaiting first login"}{user.last_sign_in_at ? ` · Last login ${new Date(user.last_sign_in_at).toLocaleDateString("en-IN")}` : ""}</small></div>
                  </div>
                  <div className={styles.controls}>
                    <label>Role<select disabled={isOwner} value={roleDrafts[user.user_id] ?? (user.role as StaffRole)} onChange={(event) => setRoleDrafts((current) => ({ ...current, [user.user_id]: event.target.value as StaffRole }))}>{roleOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                    <label className={styles.toggle}><input type="checkbox" disabled={isOwner} checked={activeDrafts[user.user_id] ?? user.is_active} onChange={(event) => setActiveDrafts((current) => ({ ...current, [user.user_id]: event.target.checked }))} /> Access active</label>
                    <div className={styles.actions}>
                      {!isOwner && <button className={styles.secondaryButton} disabled={isSaving || ((roleDrafts[user.user_id] ?? user.role) === user.role && (activeDrafts[user.user_id] ?? user.is_active) === user.is_active)} type="button" onClick={() => void saveAccess(user)}>Save access</button>}
                      {!isOwner && <button className={styles.textButton} disabled={isSaving || !user.email} type="button" onClick={() => void sendPasswordReset(user)}>Send password reset</button>}
                    </div>
                  </div>
                  {role && <p className={styles.roleSummary}><strong>{role.label} access:</strong> {role.modules.join(" · ")}</p>}
                </article>
              );
            })}
          </div>
        ) : <p className={styles.empty}>No staff accounts match your search.</p>}
      </section>

      <section className={styles.panel}>
        <h2>Role access guide</h2>
        <p className={styles.panelDescription}>Roles use the existing staff profile role and database RLS rules. This screen does not create a second roles or permissions system.</p>
        <div className={styles.roleGrid}>{roleOptions.map((role) => <article key={role.value}><strong>{role.label}</strong><span>{role.description}</span><small>{role.modules.join(" · ")}</small></article>)}</div>
      </section>
    </div>
  );
}
