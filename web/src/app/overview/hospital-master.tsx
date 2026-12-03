"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  createHospitalBed,
  createHospitalDoctor,
  createHospitalService,
  createHospitalServiceTariff,
  createHospitalWard,
  loadHospitalMaster,
  saveHospitalInfo,
  setHospitalDoctorActive,
  setHospitalServiceActive,
  setHospitalWardActive,
} from "@/lib/hospital/operations";
import styles from "./hospital-master.module.css";

type MasterSection = "hospital" | "wards" | "doctors" | "services";
type HospitalInfo = { id?:string; name:string; registrationNumber:string; address:string; phone:string; email:string; website:string };
type Ward = { id:string; name:string; code:string; wardType:string; floor:string; active:boolean };
type Bed = { id:string; wardId:string; bedNumber:string; bedType:string; dailyTariff:number; available:boolean; active:boolean };
type Doctor = { id:string; name:string; registrationNumber:string; specialization:string; qualification:string; phone:string; email:string; consultationFee:number; active:boolean };
type Service = { id:string; code:string; name:string; category:string; description:string; active:boolean };
type Tariff = { id:string; serviceId:string; tariffName:string; amount:number; effectiveFrom:string; active:boolean };

const sections: {id:MasterSection; label:string}[] = [
  { id:"hospital", label:"Hospital Info" },
  { id:"wards", label:"Wards & Beds" },
  { id:"doctors", label:"Doctors" },
  { id:"services", label:"Services & Tariff" },
];

export default function HospitalMaster() {
  const [activeSection,setActiveSection] = useState<MasterSection>("hospital");
  const [hospitalInfo,setHospitalInfo] = useState<HospitalInfo | null>(null);
  const [wards,setWards] = useState<Ward[]>([]);
  const [beds,setBeds] = useState<Bed[]>([]);
  const [doctors,setDoctors] = useState<Doctor[]>([]);
  const [services,setServices] = useState<Service[]>([]);
  const [tariffs,setTariffs] = useState<Tariff[]>([]);
  const [showWardForm,setShowWardForm] = useState(false);
  const [showBedForm,setShowBedForm] = useState(false);
  const [showDoctorForm,setShowDoctorForm] = useState(false);
  const [showServiceForm,setShowServiceForm] = useState(false);
  const [showTariffForm,setShowTariffForm] = useState(false);
  const [message,setMessage] = useState("");
  const [isLoading,setIsLoading] = useState(true);

  async function reload() {
    const data = await loadHospitalMaster();
    setHospitalInfo(data.hospitalInfo);
    setWards(data.wards);
    setBeds(data.beds);
    setDoctors(data.doctors);
    setServices(data.services);
    setTariffs(data.tariffs);
  }

  useEffect(() => {
    let active = true;
    loadHospitalMaster().then((data) => {
      if (!active) return;
      setHospitalInfo(data.hospitalInfo); setWards(data.wards); setBeds(data.beds);
      setDoctors(data.doctors); setServices(data.services); setTariffs(data.tariffs);
    }).catch((error:unknown) => {
      if (active) setMessage(error instanceof Error ? error.message : "Unable to load hospital master.");
    }).finally(() => { if (active) setIsLoading(false); });
    return () => { active=false; };
  }, []);

  async function saveInfo(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form = event.currentTarget;
      const data = new FormData(form);
      const name = String(data.get("name") ?? "").trim();
      if (!name) { setMessage("Hospital name is required."); return; }
      try {
        await saveHospitalInfo({
          id:hospitalInfo?.id,
          name,
          registrationNumber:String(data.get("registrationNumber") ?? "").trim(),
          address:String(data.get("address") ?? "").trim(),
          phone:String(data.get("phone") ?? "").trim(),
          email:String(data.get("email") ?? "").trim(),
          website:String(data.get("website") ?? "").trim(),
        });
        await reload();
        setMessage("Hospital information saved.");
      } catch (error) {
        setMessage(error instanceof Error ? error.message : "Unable to save hospital information.");
      }
    }

    async function addWard(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form=event.currentTarget; const data=new FormData(form);
      const name=String(data.get("name") ?? "").trim();
      const code=String(data.get("code") ?? "").trim().toUpperCase();
      const wardType=String(data.get("wardType") ?? "").trim();
      if(!name||!code||!wardType){setMessage("Complete the ward name, code, and type.");return;}
      try { await createHospitalWard({name,code,wardType,floor:String(data.get("floor") ?? "").trim()}); await reload(); setShowWardForm(false); form.reset(); setMessage(`${name} ward added.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to add ward.");}
    }

    async function toggleWard(id:string,active:boolean) {
      try { await setHospitalWardActive(id,!active); await reload(); setMessage(`Ward ${active?"deactivated":"activated"}.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to update ward.");}
    }

    async function addBed(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form=event.currentTarget; const data=new FormData(form);
      const wardId=String(data.get("wardId") ?? "");
      const bedNumber=String(data.get("bedNumber") ?? "").trim();
      const bedType=String(data.get("bedType") ?? "").trim();
      const dailyTariff=Number(data.get("dailyTariff"));
      if(!wardId||!bedNumber||!bedType||!Number.isFinite(dailyTariff)||dailyTariff<0){setMessage("Complete the bed details and enter a valid tariff.");return;}
      try { await createHospitalBed({wardId,bedNumber,bedType,dailyTariff}); await reload(); setShowBedForm(false); form.reset(); setMessage(`Bed ${bedNumber} added.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to add bed.");}
    }

    async function addDoctor(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form=event.currentTarget; const data=new FormData(form);
      const name=String(data.get("name") ?? "").trim();
      const specialization=String(data.get("specialization") ?? "").trim();
      const consultationFee=Number(data.get("consultationFee"));
      if(!name||!specialization||!Number.isFinite(consultationFee)||consultationFee<0){setMessage("Enter the doctor name, specialization, and a valid consultation fee.");return;}
      try {
        await createHospitalDoctor({name,specialization,consultationFee,
          registrationNumber:String(data.get("registrationNumber") ?? "").trim(),
          qualification:String(data.get("qualification") ?? "").trim(),
          phone:String(data.get("phone") ?? "").trim(),
          email:String(data.get("email") ?? "").trim(),
        });
        await reload(); setShowDoctorForm(false); form.reset(); setMessage(`${name} added to the doctor master.`);
      } catch(error){setMessage(error instanceof Error?error.message:"Unable to add doctor.");}
    }

    async function toggleDoctor(id:string,active:boolean) {
      try { await setHospitalDoctorActive(id,!active); await reload(); setMessage(`Doctor ${active?"deactivated":"activated"}.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to update doctor.");}
    }

    async function addService(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form=event.currentTarget; const data=new FormData(form);
      const code=String(data.get("code") ?? "").trim().toUpperCase();
      const name=String(data.get("name") ?? "").trim();
      const category=String(data.get("category") ?? "").trim();
      if(!code||!name||!category){setMessage("Complete the service code, name, and category.");return;}
      try { await createHospitalService({code,name,category,description:String(data.get("description") ?? "").trim()}); await reload(); setShowServiceForm(false); form.reset(); setMessage(`${name} added to services.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to add service.");}
    }

    async function toggleService(id:string,active:boolean) {
      try { await setHospitalServiceActive(id,!active); await reload(); setMessage(`Service ${active?"deactivated":"activated"}.`); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to update service.");}
    }

    async function addTariff(event:FormEvent<HTMLFormElement>) {
      event.preventDefault();
      const form=event.currentTarget; const data=new FormData(form);
      const serviceId=String(data.get("serviceId") ?? "");
      const tariffName=String(data.get("tariffName") ?? "").trim();
      const amount=Number(data.get("amount"));
      const effectiveFrom=String(data.get("effectiveFrom") ?? "");
      if(!serviceId||!tariffName||!effectiveFrom||!Number.isFinite(amount)||amount<0){setMessage("Complete the tariff details and enter a valid amount.");return;}
      try { await createHospitalServiceTariff({serviceId,tariffName,amount,effectiveFrom}); await reload(); setShowTariffForm(false); form.reset(); setMessage("Service tariff saved."); }
      catch(error){setMessage(error instanceof Error?error.message:"Unable to save tariff.");}
    }

    return (
      <div className={styles.masterPage} aria-busy={isLoading}>
        <header className={styles.pageHeader}>
          <div>
            <span className={styles.eyebrow}>CONFIGURATION</span>
            <h1>Hospital Master</h1>
            <p>Maintain core hospital information and operational masters.</p>
          </div>
        </header>
        {isLoading && <p className={styles.actionMessage} role="status">Loading hospital master…</p>}
        {message && <p className={styles.actionMessage} role="status">{message}</p>}
        <div className={styles.sectionTabs} role="tablist" aria-label="Hospital master sections">
          {sections.map((section)=>(
            <button key={section.id} type="button" role="tab" aria-selected={activeSection===section.id}
              className={`${styles.sectionTab} ${activeSection===section.id?styles.activeSectionTab:""}`}
              onClick={()=>{setActiveSection(section.id);setMessage("");}}>
              {section.label}
            </button>
          ))}
        </div>

        <section className={styles.sectionPanel} role="tabpanel">
          {activeSection==="hospital" && (
            <form key={`${hospitalInfo?.id ?? "new"}-${hospitalInfo?.name ?? ""}`} className={styles.infoForm} onSubmit={saveInfo}>
              <div className={styles.panelHeading}><div><span className={styles.sectionLabel}>HOSPITAL PROFILE</span><h2>Hospital Info</h2></div></div>
              <div className={styles.formGrid}>
                <label><span>Hospital name *</span><input name="name" defaultValue={hospitalInfo?.name ?? ""} required /></label>
                <label><span>Registration number</span><input name="registrationNumber" defaultValue={hospitalInfo?.registrationNumber ?? ""} /></label>
                <label className={styles.fullField}><span>Hospital address</span><textarea name="address" defaultValue={hospitalInfo?.address ?? ""} rows={3} /></label>
                <label><span>Phone</span><input name="phone" type="tel" defaultValue={hospitalInfo?.phone ?? ""} /></label>
                <label><span>Email</span><input name="email" type="email" defaultValue={hospitalInfo?.email ?? ""} /></label>
                <label><span>Website</span><input name="website" type="url" placeholder="https://" defaultValue={hospitalInfo?.website ?? ""} /></label>
              </div>
              <div className={styles.formActions}><button className={styles.primaryButton} type="submit">Save hospital info</button></div>
            </form>
          )}

          {activeSection==="wards" && (
            <>
              <div className={styles.panelHeading}>
                <div><span className={styles.sectionLabel}>CAPACITY</span><h2>Wards & Beds</h2><p>{wards.length} wards · {beds.length} beds</p></div>
                <div className={styles.headingActions}>
                  <button className={styles.secondaryButton} type="button" onClick={()=>setShowBedForm((v)=>!v)} disabled={!wards.length}>Add Bed</button>
                  <button className={styles.primaryButton} type="button" onClick={()=>setShowWardForm((v)=>!v)}>Add Ward</button>
                </div>
              </div>
              {showWardForm && <form className={styles.inlineForm} onSubmit={addWard}>
                <label><span>Ward name *</span><input name="name" required /></label>
                <label><span>Code *</span><input name="code" required /></label>
                <label><span>Type *</span><input name="wardType" placeholder="General / ICU / Private" required /></label>
                <label><span>Floor</span><input name="floor" /></label>
                <button className={styles.primaryButton} type="submit">Save Ward</button>
              </form>}
              {showBedForm && <form className={styles.inlineForm} onSubmit={addBed}>
                <label><span>Ward *</span><select name="wardId" required><option value="">Select ward</option>{wards.filter((w)=>w.active).map((w)=><option key={w.id} value={w.id}>{w.name}</option>)}</select></label>
                <label><span>Bed number *</span><input name="bedNumber" required /></label>
                <label><span>Bed type *</span><input name="bedType" placeholder="General / ICU / Deluxe" required /></label>
                <label><span>Daily tariff</span><input name="dailyTariff" type="number" min="0" step="0.01" defaultValue="0" /></label>
                <button className={styles.primaryButton} type="submit">Save Bed</button>
              </form>}
              <div className={styles.cardGrid}>
                {wards.map((ward)=><article className={styles.masterCard} key={ward.id}>
                  <div className={styles.cardTitle}><strong>{ward.name}</strong><span className={ward.active?styles.activeStatus:styles.inactiveStatus}>{ward.active?"Active":"Inactive"}</span></div>
                  <p>{ward.code} · {ward.wardType}{ward.floor?` · Floor ${ward.floor}`:""}</p>
                  <p>{beds.filter((bed)=>bed.wardId===ward.id).length} beds</p>
                  <button className={styles.secondaryButton} type="button" onClick={()=>void toggleWard(ward.id,ward.active)}>{ward.active?"Deactivate":"Activate"}</button>
                </article>)}
                {!wards.length && <p className={styles.emptyState}>No wards configured yet.</p>}
              </div>
            </>
          )}

          {activeSection==="doctors" && (
            <>
              <div className={styles.panelHeading}>
                <div><span className={styles.sectionLabel}>CLINICAL DIRECTORY</span><h2>Doctors</h2><p>{doctors.length} doctor records</p></div>
                <button className={styles.primaryButton} type="button" onClick={()=>setShowDoctorForm((v)=>!v)}>Add Doctor</button>
              </div>
              {showDoctorForm && <form className={styles.infoForm} onSubmit={addDoctor}>
                <div className={styles.formGrid}>
                  <label><span>Doctor name *</span><input name="name" required /></label>
                  <label><span>Registration number</span><input name="registrationNumber" /></label>
                  <label><span>Specialization *</span><input name="specialization" required /></label>
                  <label><span>Qualification</span><input name="qualification" /></label>
                  <label><span>Phone</span><input name="phone" type="tel" /></label>
                  <label><span>Email</span><input name="email" type="email" /></label>
                  <label><span>Consultation fee *</span><input name="consultationFee" type="number" min="0" step="0.01" defaultValue="0" required /></label>
                </div>
                <div className={styles.formActions}><button className={styles.primaryButton} type="submit">Save Doctor</button></div>
              </form>}
              <div className={styles.cardGrid}>
                {doctors.map((doctor)=><article className={styles.masterCard} key={doctor.id}>
                  <div className={styles.cardTitle}><strong>Dr. {doctor.name}</strong><span className={doctor.active?styles.activeStatus:styles.inactiveStatus}>{doctor.active?"Active":"Inactive"}</span></div>
                  <p>{doctor.specialization}{doctor.qualification?` · ${doctor.qualification}`:""}</p>
                  {doctor.registrationNumber && <p>Registration: {doctor.registrationNumber}</p>}
                  <p>Consultation: ₹{doctor.consultationFee.toLocaleString("en-IN")}</p>
                  <button className={styles.secondaryButton} type="button" onClick={()=>void toggleDoctor(doctor.id,doctor.active)}>{doctor.active?"Deactivate":"Activate"}</button>
                </article>)}
                {!doctors.length && <p className={styles.emptyState}>No doctors configured yet.</p>}
              </div>
            </>
          )}

          {activeSection==="services" && (
            <>
              <div className={styles.panelHeading}>
                <div><span className={styles.sectionLabel}>CHARGES</span><h2>Services & Tariff</h2><p>{services.length} services · {tariffs.length} tariffs</p></div>
                <div className={styles.headingActions}>
                  <button className={styles.secondaryButton} type="button" onClick={()=>setShowTariffForm((v)=>!v)} disabled={!services.length}>Add Tariff</button>
                  <button className={styles.primaryButton} type="button" onClick={()=>setShowServiceForm((v)=>!v)}>Add Service</button>
                </div>
              </div>
              {showServiceForm && <form className={styles.inlineForm} onSubmit={addService}>
                <label><span>Code *</span><input name="code" required /></label>
                <label><span>Service name *</span><input name="name" required /></label>
                <label><span>Category *</span><input name="category" required /></label>
                <label><span>Description</span><input name="description" /></label>
                <button className={styles.primaryButton} type="submit">Save Service</button>
              </form>}
              {showTariffForm && <form className={styles.inlineForm} onSubmit={addTariff}>
                <label><span>Service *</span><select name="serviceId" required><option value="">Select service</option>{services.filter((s)=>s.active).map((s)=><option key={s.id} value={s.id}>{s.name}</option>)}</select></label>
                <label><span>Tariff name *</span><input name="tariffName" required /></label>
                <label><span>Amount *</span><input name="amount" type="number" min="0" step="0.01" required /></label>
                <label><span>Effective from *</span><input name="effectiveFrom" type="date" required /></label>
                <button className={styles.primaryButton} type="submit">Save Tariff</button>
              </form>}
              <div className={styles.cardGrid}>
                {services.map((service)=><article className={styles.masterCard} key={service.id}>
                  <div className={styles.cardTitle}><strong>{service.name}</strong><span className={service.active?styles.activeStatus:styles.inactiveStatus}>{service.active?"Active":"Inactive"}</span></div>
                  <p>{service.code} · {service.category}</p>
                  {service.description && <p>{service.description}</p>}
                  {tariffs.filter((tariff)=>tariff.serviceId===service.id).map((tariff)=><p key={tariff.id}>{tariff.tariffName}: ₹{tariff.amount.toLocaleString("en-IN")}</p>)}
                  <button className={styles.secondaryButton} type="button" onClick={()=>void toggleService(service.id,service.active)}>{service.active?"Deactivate":"Activate"}</button>
                </article>)}
                {!services.length && <p className={styles.emptyState}>No services configured yet.</p>}
              </div>
            </>
          )}
        </section>
      </div>
    );
  }
