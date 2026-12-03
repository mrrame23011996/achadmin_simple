"use client";

import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/browser";
import styles from "./requests-escalations.module.css";

type Device = { id:string; display_name:string; device_name:string; platform:string; status:string; requested_at:string; reviewed_at:string|null };

export default function StaffDeviceApprovals() {
  const [devices,setDevices]=useState<Device[]>([]);
  const [loading,setLoading]=useState(true);
  const [busy,setBusy]=useState<string|null>(null);
  const [error,setError]=useState("");
  const [notice,setNotice]=useState("");
  const load=useCallback(async()=>{
    setLoading(true);setError("");
    const {data,error:loadError}=await createClient().rpc("owner_list_staff_mobile_devices");
    if(loadError)setError(loadError.message);
    else setDevices((data??[]) as Device[]);
    setLoading(false);
  },[]);
  useEffect(()=>{const timer=window.setTimeout(()=>{void load();},0);return()=>window.clearTimeout(timer);},[load]);
  async function decide(device:Device,decision:"approve"|"reject"|"revoke"){
    setBusy(device.id);setError("");setNotice("");
    const {error:actionError}=await createClient().rpc("owner_review_staff_mobile_device",{p_device_record_id:device.id,p_decision:decision});
    if(actionError)setError(actionError.message);
    else {setNotice(decision==="approve"?"Phone approved. Staff App access is now enabled on this phone.":decision==="reject"?"Phone approval request rejected.":"Phone access revoked.");await load();}
    setBusy(null);
  }
  const pending=devices.filter(d=>d.status==="Pending");
  const approved=devices.filter(d=>d.status==="Approved");
  return <div className={styles.deviceWorkspace}>
    <div className={styles.deviceHeading}><div><h2>Staff phone approvals</h2><p>Approve each phone before staff can open the Staff App. A different phone needs its own approval.</p></div><button className={styles.deviceRefresh} type="button" onClick={()=>void load()} disabled={loading}>Refresh</button></div>
    {notice&&<p className={styles.deviceNotice} role="status">{notice}</p>}
    {error&&<p className={styles.deviceError} role="alert">{error}</p>}
    {loading?<p className={styles.deviceEmpty}>Loading phone requests…</p>:<>
      <h3>Pending requests ({pending.length})</h3>
      {pending.length===0?<p className={styles.deviceEmpty}>No phone approvals are waiting.</p>:pending.map(d=><article className={styles.deviceCard} key={d.id}>
        <div><strong>{d.display_name}</strong><span>{d.device_name} · {d.platform.toUpperCase()}</span><small>Requested {new Date(d.requested_at).toLocaleString("en-IN")}</small></div>
        <div className={styles.deviceActions}><button className={styles.deviceApprove} disabled={busy===d.id} onClick={()=>void decide(d,"approve")}>Approve phone</button><button className={styles.deviceReject} disabled={busy===d.id} onClick={()=>void decide(d,"reject")}>Reject</button></div>
      </article>)}
      <h3>Approved phones ({approved.length})</h3>
      {approved.length===0?<p className={styles.deviceEmpty}>No approved phones yet.</p>:approved.map(d=><article className={styles.deviceCard} key={d.id}>
        <div><strong>{d.display_name}</strong><span>{d.device_name} · {d.platform.toUpperCase()}</span><small>Approved {d.reviewed_at?new Date(d.reviewed_at).toLocaleString("en-IN"):""}</small></div>
        <div className={styles.deviceActions}><button className={styles.deviceReject} disabled={busy===d.id} onClick={()=>void decide(d,"revoke")}>Revoke phone access</button></div>
      </article>)}
    </>}
  </div>;
}