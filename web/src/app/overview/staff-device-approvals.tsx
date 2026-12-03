"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import styles from "./staff-device-approvals.module.css";

type Device = {
  id: string;
  display_name: string;
  employee_number: string | null;
  department_name: string | null;
  device_name: string;
  platform: string;
  status: "pending" | "approved" | "rejected" | "revoked";
  created_at: string;
  last_seen_at: string;
  reviewed_at: string | null;
};

export default function StaffDeviceApprovals() {
  const [devices, setDevices] = useState<Device[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    const { data, error: requestError } = await createClient().rpc("owner_list_staff_mobile_devices");
    if (requestError) setError(requestError.message);
    else setDevices((data ?? []) as Device[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(timer);
  }, [load]);

  async function decide(device: Device, decision: "approve" | "reject" | "revoke") {
    setBusyId(device.id);
    setError("");
    setNotice("");
    const { error: actionError } = await createClient().rpc("owner_review_staff_mobile_device", {
      p_device_id: device.id,
      p_decision: decision,
    });
    if (actionError) setError(actionError.message);
    else {
      setNotice(decision === "approve" ? "Phone approved. Staff can now use the Staff App on this phone." :
        decision === "reject" ? "Phone approval request rejected." : "Phone access revoked immediately.");
      await load();
    }
    setBusyId(null);
  }

  const pending = devices.filter((device) => device.status === "pending");
  const other = devices.filter((device) => device.status !== "pending");

  return (
    <div className={styles.wrap}>
      <div className={styles.heading}>
        <div>
          <h2>Staff phone approvals</h2>
          <p>Approve each phone once. Staff cannot use the Staff App until the phone is approved. Revoking a phone blocks that phone immediately.</p>
        </div>
        <button type="button" className={styles.refresh} onClick={() => void load()} disabled={loading}>Refresh</button>
      </div>
      {error && <p className={styles.error} role="alert">{error}</p>}
      {notice && <p className={styles.notice} role="status">{notice}</p>}
      {loading ? <p className={styles.empty}>Loading phone requests…</p> : pending.length === 0 ?
        <p className={styles.empty}>No phone approval requests are waiting.</p> :
        <div className={styles.list}>
          {pending.map((device) => (
            <article className={styles.device} key={device.id}>
              <div className={styles.deviceInfo}>
                <strong>{device.display_name}</strong>
                <span>{device.employee_number ? device.employee_number + " · " : ""}{device.department_name ?? "Staff"}</span>
                <span>{device.device_name} · {device.platform.toUpperCase()}</span>
                <small>Requested {new Date(device.created_at).toLocaleString("en-IN")}</small>
              </div>
              <div className={styles.actions}>
                <button type="button" className={styles.approve} disabled={busyId === device.id} onClick={() => void decide(device, "approve")}>Approve phone</button>
                <button type="button" className={styles.reject} disabled={busyId === device.id} onClick={() => void decide(device, "reject")}>Reject</button>
              </div>
            </article>
          ))}
        </div>
      }
      <h3>Previously reviewed phones</h3>
      {other.length === 0 ? <p className={styles.empty}>No other phones yet.</p> : <div className={styles.list}>
        {other.map((device) => (
          <article className={styles.device} key={device.id}>
            <div className={styles.deviceInfo}>
              <strong>{device.display_name}</strong>
              <span>{device.device_name} · {device.platform.toUpperCase()}</span>
              <span className={styles[device.status]}>{device.status.toUpperCase()}</span>
              <small>Last seen {new Date(device.last_seen_at).toLocaleString("en-IN")}</small>
            </div>
            {device.status === "approved" && <div className={styles.actions}>
              <button type="button" className={styles.reject} disabled={busyId === device.id} onClick={() => void decide(device, "revoke")}>Revoke phone</button>
            </div>}
          </article>
        ))}
      </div>}
    </div>
  );
}
