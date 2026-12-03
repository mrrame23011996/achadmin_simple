"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { loadReceptionRecords, loadIpdMasterOptions, registerOpdPatient as saveOpdPatient, updateOpdPatient as saveOpdPatientChanges, registerDirectIpdPatient as saveDirectIpdPatient, admitExistingOpdPatient as saveOpdAdmission, dischargeAdmission as saveDischargeAdmission, type IpdWardOption, type IpdBedOption } from "@/lib/hospital/reception";
import AdmissionsBillingTable from "./admissions-billing-table";
import OpdBillingTable from "./opd-billing-table";
import styles from "./reception.module.css";

type PatientDetails = {
  name: string;
  age: number;
  gender: string;
  address: string;
  phone: string;
};

type OpdPatient = PatientDetails & {
  id: string;
  patientId: string;
  visitId: string;
  patientNumber: string;
  visitAt: string;
};

type Admission = PatientDetails & {
  id: string;
  admissionId: string;
  patientId: string;
  patientNumber?: string;
  opdId?: string;
  prefix?: string;
  source: "OPD" | "Direct" | "Emergency";
  admittedAt: string;
  admissionDate?: string;
  admissionTime?: string;
  referringDoctor?: string;
  ward?: string;
  bedNo?: string;
  attenderName?: string;
  attenderRelation?: string;
  attenderMobile?: string;
  attenderAddress?: string;
};

type Discharge = Admission & {
  dischargedAt?: string;
};

type Department = "OPD" | "IPD";


function readPatientDetails(form: HTMLFormElement): PatientDetails | null {
  const formData = new FormData(form);
  const name = String(formData.get("patientName") ?? "").trim();
  const ageValue = String(formData.get("age") ?? "").trim();
  const age = Number(ageValue);
  const gender = String(formData.get("gender") ?? "").trim();
  const address = String(formData.get("address") ?? "").trim();
  const phone = String(formData.get("phone") ?? "").trim();

  if (
    !name ||
    !ageValue ||
    !Number.isInteger(age) ||
    age < 0 ||
    age > 125 ||
    !gender ||
    !address
  ) {
    return null;
  }

  return { name, age, gender, address, phone };
}

function readIpdRegistrationDetails(
  form: HTMLFormElement,
): Omit<Admission, "id" | "admissionId" | "patientId" | "source" | "admittedAt"> | null {
  const formData = new FormData(form);
  const prefix = String(formData.get("prefix") ?? "").trim();
  const fullName = String(formData.get("fullName") ?? "").trim();
  const ageValue = String(formData.get("age") ?? "").trim();
  const age = Number(ageValue);
  const gender = String(formData.get("gender") ?? "").trim();
  const admissionDate = String(formData.get("admissionDate") ?? "").trim();
  const admissionTime = String(formData.get("admissionTime") ?? "").trim();
  const referringDoctor = String(formData.get("referringDoctor") ?? "").trim();
  const ward = String(formData.get("ward") ?? "").trim();
  const bedNo = String(formData.get("bedNo") ?? "").trim();
  const attenderName = String(formData.get("attenderName") ?? "").trim();
  const attenderRelation = String(formData.get("attenderRelation") ?? "").trim();
  const attenderMobile = String(formData.get("attenderMobile") ?? "").trim();
  const attenderAddress = String(formData.get("attenderAddress") ?? "").trim();

  if (
    !fullName ||
    !ageValue ||
    !Number.isInteger(age) ||
    age < 0 ||
    age > 125 ||
    !gender ||
    !admissionDate ||
    !admissionTime ||
    !ward ||
    !attenderName ||
    !attenderRelation ||
    !attenderMobile ||
    !attenderAddress
  ) {
    return null;
  }

  return {
    name: [prefix, fullName].filter(Boolean).join(" "),
    age,
    gender,
    address: attenderAddress,
    phone: attenderMobile,
    prefix,
    admissionDate,
    admissionTime,
    referringDoctor,
    ward,
    bedNo,
    attenderName,
    attenderRelation,
    attenderMobile,
    attenderAddress,
  };
}

function matchesIpdRecord(patient: Admission, query: string) {
  return [
    patient.name,
    patient.id,
    patient.phone,
    patient.opdId,
    patient.ward,
    patient.bedNo,
    patient.attenderName,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(query);
}

function PatientRegistrationForm({
  onSubmit,
}: {
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
}) {
  return (
    <form className={styles.registrationForm} onSubmit={onSubmit}>
      <label className={styles.field}>
        <span>Patient name</span>
        <input
          autoComplete="name"
          name="patientName"
          placeholder="Enter full name"
          required
        />
      </label>
      <div className={styles.formRow}>
        <label className={styles.field}>
          <span>Age</span>
          <input
            max="125"
            min="0"
            name="age"
            placeholder="Age in years"
            required
            step="1"
            type="number"
          />
        </label>
        <label className={styles.field}>
          <span>Gender</span>
          <select name="gender" required>
            <option disabled value="">
              Select gender
            </option>
            <option>Female</option>
            <option>Male</option>
            <option>Other</option>
            <option>Prefer not to say</option>
          </select>
        </label>
      </div>
      <label className={styles.field}>
        <span>Address</span>
        <textarea
          autoComplete="street-address"
          name="address"
          placeholder="Enter residential address"
          required
          rows={3}
        />
      </label>
      <label className={styles.field}>
        <span>Phone number <small>(optional)</small></span>
        <input
          autoComplete="tel"
          name="phone"
          placeholder="Enter phone number"
          type="tel"
        />
      </label>

      <button className={styles.registerButton} type="submit">
        Register OPD patient
      </button>
    </form>
  );
}

function IpdRegistrationForm({
  emergency,
  onEmergencyChange,
  onSubmit,
  wards,
  beds,
  patient,
}: {
  emergency: boolean;
  onEmergencyChange: (checked: boolean) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  wards: IpdWardOption[];
  beds: IpdBedOption[];
  patient?: OpdPatient;
}) {
  const [selectedWard, setSelectedWard] = useState("");
  const [selectedBed, setSelectedBed] = useState("");
  const selectedWardId = wards.find((ward) => ward.name === selectedWard)?.id ?? "";
  const availableBeds = beds.filter((bed) => bed.wardId === selectedWardId);
  return (
    <form className={`${styles.registrationForm} ${styles.ipdRegistrationPrint}`} onSubmit={onSubmit}>
      <div className={styles.printDocumentHeading}><strong>ATHARVA CHEST HOSPITAL</strong><span>INPATIENT REGISTRATION FORM</span></div>
      <div className={styles.nameFormRow}>
        <label className={styles.field}>
          <span>Prefix</span>
          <select defaultValue="" name="prefix">
            <option value="">None</option>
            <option>Dr</option>
            <option>Master</option>
            <option>Miss</option>
            <option>Mr</option>
            <option>Mrs</option>
            <option>Ms</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Full Name</span>
          <input
            autoComplete="name"
            name="fullName"
            placeholder="Enter full name"
            defaultValue={patient?.name ?? ""}
            readOnly={Boolean(patient)}
            required
          />
        </label>
      </div>

      <div className={styles.formRow}>
        <label className={styles.field}>
          <span>Gender</span>
          <select defaultValue={patient?.gender ?? ""} name="gender" required>
            <option disabled value="">
              Select gender
            </option>
            <option>Female</option>
            <option>Male</option>
            <option>Other</option>
            <option>Prefer not to say</option>
          </select>
        </label>
        <label className={styles.field}>
          <span>Age</span>
          <input
            max="125"
            min="0"
            name="age"
            placeholder="Age in years"
            defaultValue={patient?.age ?? ""}
            readOnly={Boolean(patient)}
            required
            step="1"
            type="number"
          />
        </label>
      </div>

      <div className={styles.formRow}>
        <label className={styles.field}>
          <span>Admission Date</span>
          <input name="admissionDate" defaultValue={patient ? new Date().toLocaleDateString("en-CA") : ""} required type="date" />
        </label>
        <label className={styles.field}>
          <span>Admission Time</span>
          <input name="admissionTime" defaultValue={patient ? new Date().toTimeString().slice(0, 5) : ""} required type="time" />
        </label>
      </div>

      <label className={styles.field}>
        <span>Ref. Doctor</span>
        <input
          autoComplete="name"
          name="referringDoctor"
          placeholder="Enter referring doctor"
        />
      </label>

      <div className={styles.formRow}>
        <label className={styles.field}>
          <span>Ward</span>
          <select name="ward" value={selectedWard} onChange={(event) => { setSelectedWard(event.target.value); setSelectedBed(""); }} required>
            <option value="">Select ward</option>
            {wards.map((ward) => <option key={ward.id} value={ward.name}>{ward.name}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span>Bed No <small>(optional)</small></span>
          <select name="bedNo" value={selectedBed} onChange={(event) => setSelectedBed(event.target.value)} disabled={!selectedWard}>
            <option value="">No bed selected</option>
            {availableBeds.map((bed) => <option key={bed.id} value={bed.bedNumber}>{bed.bedNumber}</option>)}
          </select>
        </label>
      </div>

      <fieldset className={styles.attenderDetails}>
        <legend>Attender Details</legend>
        <div className={styles.registrationForm}>
          <label className={styles.field}>
            <span>Attender Name</span>
            <input name="attenderName" placeholder="Enter attender name" defaultValue={patient?.name ?? ""} required />
          </label>
          <div className={styles.formRow}>
            <label className={styles.field}>
              <span>Relation</span>
              <input name="attenderRelation" placeholder="Relation to patient" defaultValue={patient ? "Self" : ""} required />
            </label>
            <label className={styles.field}>
              <span>Mobile No</span>
              <input
                autoComplete="tel"
                name="attenderMobile"
                placeholder="Enter mobile number"
                defaultValue={patient?.phone ?? ""}
                required
                type="tel"
              />
            </label>
          </div>
          <label className={styles.field}>
            <span>Address</span>
            <textarea
              autoComplete="street-address"
              name="attenderAddress"
              placeholder="Enter attender address"
              defaultValue={patient?.address ?? ""}
              required
              rows={3}
            />
          </label>
        </div>
      </fieldset>

      {!patient && <label className={styles.emergencyToggle}>
        <input
          checked={emergency}
          onChange={(event) => onEmergencyChange(event.target.checked)}
          type="checkbox"
        />
        <span className={styles.checkboxMark} aria-hidden="true">
          <svg viewBox="0 0 16 16" fill="none">
            <path d="m3 8 3.2 3.2L13 4.5" />
          </svg>
        </span>
        <span>
          <strong>Emergency admission</strong>
          <small>Mark this direct IPD registration as an emergency.</small>
        </span>
      </label>}

      <div className={styles.ipdFormActions}>
        <button className={styles.printButton} type="button" onClick={() => window.print()}>Print A4 form</button>
        <button className={styles.registerButton} type="submit">
          {patient ? "Complete IPD admission" : "Register IPD patient"}
        </button>
      </div>
    </form>
  );
}


export default function ReceptionDesk() {
  const [activeDepartment, setActiveDepartment] = useState<Department>("OPD");
  const [opdPatients, setOpdPatients] = useState<OpdPatient[]>([]);
  const [admissions, setAdmissions] = useState<Admission[]>([]);
  const [discharges, setDischarges] = useState<Discharge[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [opdSearch, setOpdSearch] = useState("");
  const [admissionsSearch, setAdmissionsSearch] = useState("");
  const [dischargesSearch, setDischargesSearch] = useState("");
  const [emergencyDirectIpd, setEmergencyDirectIpd] = useState(false);
  const [selectedOpdPatient, setSelectedOpdPatient] = useState<OpdPatient | null>(null);
  const [editingOpdPatient, setEditingOpdPatient] = useState<OpdPatient | null>(null);
  const [savingOpdPatient, setSavingOpdPatient] = useState(false);
  const [ipdWards, setIpdWards] = useState<IpdWardOption[]>([]);
  const [ipdBeds, setIpdBeds] = useState<IpdBedOption[]>([]);
  const [ipdFormVersion, setIpdFormVersion] = useState(0);
  const [message, setMessage] = useState("");
  const refreshRecords = async () => {
    const [records, masterOptions] = await Promise.all([loadReceptionRecords(), loadIpdMasterOptions()]);
    setOpdPatients(records.opdPatients);
    setAdmissions(records.admissions);
    setDischarges(records.discharges);
    setIpdWards(masterOptions.wards);
    setIpdBeds(masterOptions.beds);
  };

  useEffect(() => {
    let active = true;
    Promise.all([loadReceptionRecords(), loadIpdMasterOptions()])
      .then(([records, masterOptions]) => {
        if (!active) return;
        setOpdPatients(records.opdPatients);
        setAdmissions(records.admissions);
        setDischarges(records.discharges);
        setIpdWards(masterOptions.wards);
        setIpdBeds(masterOptions.beds);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load hospital records.");
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => { active = false; };
  }, []);

  const opdSearchResults = useMemo(() => {
    const query = opdSearch.trim().toLowerCase();
    if (!query) return opdPatients;
    return opdPatients.filter((patient) =>
      `${patient.name} ${patient.id} ${patient.phone}`.toLowerCase().includes(query),
    );
  }, [opdPatients, opdSearch]);

  const currentAdmissionResults = useMemo(() => {
    const query = admissionsSearch.trim().toLowerCase();
    return admissions.filter((patient) => matchesIpdRecord(patient, query));
  }, [admissions, admissionsSearch]);

  const dischargeResults = useMemo(() => {
    const query = dischargesSearch.trim().toLowerCase();
    return discharges.filter((patient) => matchesIpdRecord(patient, query));
  }, [discharges, dischargesSearch]);


  async function registerOpdPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const patientDetails = readPatientDetails(form);
    if (!patientDetails) {
      setMessage("Complete the required patient details to continue.");
      return;
    }
    setMessage("Saving OPD registration…");
    try {
      const result = await saveOpdPatient(patientDetails);
      await refreshRecords();
      setMessage(`${String(result.full_name)} registered successfully. Patient No: ${String(result.patient_number)} · OPD No: ${String(result.opd_number)}`);
      form.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save OPD registration.");
    }
  }

  async function registerIpdPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const details = readIpdRegistrationDetails(form);
    if (!details) {
      setMessage("Complete the required patient details to continue.");
      return;
    }
    setMessage(selectedOpdPatient ? "Completing IPD admission…" : "Saving IPD admission…");
    try {
      if (selectedOpdPatient) {
        const result = await saveOpdAdmission({
          patientId: selectedOpdPatient.patientId,
          visitId: selectedOpdPatient.visitId,
          admissionDate: details.admissionDate ?? "",
          admissionTime: details.admissionTime ?? "",
          referringDoctor: details.referringDoctor ?? "",
          ward: details.ward ?? "",
          bedNo: details.bedNo ?? "",
          attenderName: details.attenderName ?? "",
          attenderRelation: details.attenderRelation ?? "",
          attenderMobile: details.attenderMobile ?? "",
          attenderAddress: details.attenderAddress ?? "",
        });
        await refreshRecords();
        setMessage(selectedOpdPatient.name + " admitted successfully. IP No: " + String(result.ip_number));
        setSelectedOpdPatient(null);
        setIpdFormVersion((version) => version + 1);
        form.reset();
        return;
      }
      const result = await saveDirectIpdPatient({
        name: details.name, age: details.age, gender: details.gender,
        address: details.address, phone: details.phone,
        admissionDate: details.admissionDate ?? "", admissionTime: details.admissionTime ?? "",
        referringDoctor: details.referringDoctor ?? "", ward: details.ward ?? "",
        bedNo: details.bedNo ?? "", attenderName: details.attenderName ?? "",
        attenderRelation: details.attenderRelation ?? "", attenderMobile: details.attenderMobile ?? "",
        attenderAddress: details.attenderAddress ?? "", emergency: emergencyDirectIpd,
      });
      await refreshRecords();
      setMessage(`${String(result.full_name)} admitted successfully. Patient No: ${String(result.patient_number)} · IP No: ${String(result.ip_number)}`);
      setEmergencyDirectIpd(false);
      setIpdFormVersion((version) => version + 1);
      form.reset();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to save IPD admission.");
    }
  }

  async function updateOpdPatient(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingOpdPatient) return;
    const form = new FormData(event.currentTarget);
    const name = String(form.get("patientName") ?? "").trim();
    const age = Number(form.get("age"));
    const gender = String(form.get("gender") ?? "").trim();
    const address = String(form.get("address") ?? "").trim();
    const phone = String(form.get("phone") ?? "").trim();
    if (!name || !Number.isInteger(age) || age < 0 || age > 125 || !gender || !address) {
      setMessage("Enter a valid name, age, gender and address."); return;
    }
    setSavingOpdPatient(true); setMessage("Updating patient details…");
    try {
      await saveOpdPatientChanges({ patientId: editingOpdPatient.patientId, name, age, gender, address, phone });
      await refreshRecords(); setEditingOpdPatient(null);
      setMessage("Patient details updated successfully. Existing OPD visits and bills are unchanged.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update patient details.");
    } finally { setSavingOpdPatient(false); }
  }

  function admitFromOpd(patient: OpdPatient) {
    setMessage("");
    setSelectedOpdPatient(patient);
    setActiveDepartment("IPD");
  }

  async function dischargePatient(admission: Admission) {
    if (!window.confirm(`Discharge ${admission.name} (${admission.id})?`)) return;
    setMessage("Saving discharge…");
    try {
      await saveDischargeAdmission(admission.admissionId);
      await refreshRecords();
      setMessage(`${admission.name} was discharged successfully.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to discharge this patient.");
    }
  }


  return (
    <div className={styles.reception}>
      <header className={styles.receptionHeader}>
        <div>
          <span className={styles.eyebrow}>RECEPTION</span>
          <h1>Patient reception</h1>
          <p>Register and find patients, manage admissions, and create bills.</p>
        </div>
        <span className={styles.previewLabel}>{isLoading ? "LOADING RECORDS" : "LIVE RECORDS"}</span>
      </header>

      <div className={styles.workflowTabs} role="group" aria-label="Patient workflow">
        {(["OPD", "IPD"] as const).map((department) => (
          <button
            aria-pressed={activeDepartment === department}
            className={`${styles.workflowTab} ${
              activeDepartment === department ? styles.activeWorkflowTab : ""
            }`}
            key={department}
            onClick={() => {
              setActiveDepartment(department);
              setMessage("");
            }}
            type="button"
          >
            {department} {department === "OPD" ? "Outpatient" : "Inpatient"}
          </button>
        ))}
      </div>

      {activeDepartment === "OPD" ? (
        <>
          <div className={styles.workflowGrid}>
            <div className={styles.workflowColumn}>
              <section className={styles.panel} aria-labelledby="opd-register-title">
                <div className={styles.panelHeading}>
                  <div>
                    <span className={styles.sectionLabel}>OPD REGISTRATION</span>
                    <h2 id="opd-register-title">Register OPD patient</h2>
                  </div>
                </div>
                <p className={styles.registrationRule}>
                  Register an outpatient visit and create an OPD patient record.
                </p>
                <PatientRegistrationForm
                  onSubmit={registerOpdPatient}
                />
                {message && (
                  <p className={styles.actionMessage} role="status">{message}</p>
                )}
              </section>
            </div>

            <section className={styles.panel} aria-labelledby="opd-search-title">
              <div className={styles.panelHeading}>
                <div>
                  <span className={styles.sectionLabel}>OPD RECORDS</span>
                  <h2 id="opd-search-title">Search OPD patients</h2>
                </div>
                <span className={styles.countBadge}>{opdPatients.length} records</span>
              </div>
              <label className={styles.searchBox}>
                <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                  <circle cx="8.7" cy="8.7" r="5.7" />
                  <path d="m13 13 4.5 4.5" />
                </svg>
                <input
                  aria-label="Search OPD patients"
                  onChange={(event) => setOpdSearch(event.target.value)}
                  placeholder="Search by name, OPD ID, or phone"
                  value={opdSearch}
                />
              </label>

              <div className={styles.patientList}>
                {opdSearchResults.length ? (
                  opdSearchResults.map((patient) => {
                    const admission = admissions.find(
                      (current) => current.opdId === patient.id,
                    );
                    return (
                      <article className={styles.patientRow} key={patient.id}>
                        <span className={styles.patientAvatar}>
                          {patient.name.slice(0, 1)}
                        </span>
                        <button className={styles.patientIdentity} onClick={() => setEditingOpdPatient(patient)} type="button" aria-label={`Edit details for ${patient.name}`} style={{ border: 0, padding: 0, background: "transparent", color: "inherit", textAlign: "left", cursor: "pointer" }}>
                          <strong>{patient.name}</strong>
                          <small>
                            {patient.id} · {patient.age} · {patient.gender}
                            {patient.phone ? ` · ${patient.phone}` : ""}
                          </small>
                        </button>
                        <button
                          className={styles.admitButton}
                          disabled={Boolean(admission)}
                          onClick={() => admitFromOpd(patient)}
                          type="button"
                        >
                          {admission ? "Admitted" : "Admit to IPD"}
                        </button>
                        <details className={styles.patientBillingDetails}>
                          <summary>Billing & payments</summary>
                          <OpdBillingTable visits={[patient]} />
                        </details>
                      </article>
                    );
                  })
                ) : (
                  <p className={styles.emptyState}>
                    No OPD patients match this search.
                  </p>
                )}
              </div>
            </section>
          </div>
          {editingOpdPatient && (
            <div className={styles.billingDialogBackdrop} role="presentation" onMouseDown={(event) => {
              if (event.target === event.currentTarget && !savingOpdPatient) setEditingOpdPatient(null);
            }}>
              <section className={styles.billingDialog} role="dialog" aria-modal="true" aria-labelledby="edit-opd-patient-title">
                <div className={styles.panelHeading}>
                  <div><span className={styles.sectionLabel}>PATIENT CORRECTION</span><h2 id="edit-opd-patient-title">Edit OPD patient details</h2></div>
                  <button className={styles.textButton} type="button" disabled={savingOpdPatient} onClick={() => setEditingOpdPatient(null)}>Close</button>
                </div>
                <p className={styles.registrationRule}>{editingOpdPatient.patientNumber} · {editingOpdPatient.id}</p>
                <form className={styles.registrationForm} onSubmit={updateOpdPatient}>
                  <label className={styles.field}>Patient name<input name="patientName" defaultValue={editingOpdPatient.name} required /></label>
                  <div className={styles.formRow}>
                    <label className={styles.field}>Age<input name="age" type="number" min="0" max="125" step="1" defaultValue={editingOpdPatient.age} required /></label>
                    <label className={styles.field}>Gender<select name="gender" defaultValue={editingOpdPatient.gender} required><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select></label>
                  </div>
                  <label className={styles.field}>Address<textarea name="address" rows={3} defaultValue={editingOpdPatient.address} required /></label>
                  <label className={styles.field}>Phone number<input name="phone" type="tel" defaultValue={editingOpdPatient.phone} /></label>
                  <button className={styles.registerButton} type="submit" disabled={savingOpdPatient}>{savingOpdPatient ? "Saving…" : "Save corrections"}</button>
                </form>
              </section>
            </div>
          )}
        </>
      ) : (
        <>
          <div className={styles.workflowGrid}>
            <div className={styles.workflowColumn}>
              <section className={styles.panel} aria-labelledby="ipd-register-title">
                <div className={styles.panelHeading}>
                  <div>
                    <span className={styles.sectionLabel}>IPD REGISTRATION</span>
                    <h2 id="ipd-register-title">{selectedOpdPatient ? "Complete OPD-to-IPD admission" : "Register IPD patient"}</h2>
                  </div>
                </div>
                <p className={styles.registrationRule}>
                  {selectedOpdPatient
                    ? "Complete the admission details for " + selectedOpdPatient.name + ". Their existing patient and OPD records will be reused."
                    : "Register a direct inpatient admission. Admit existing OPD patients from OPD search."}
                </p>
                <IpdRegistrationForm
                  key={ipdFormVersion + "-" + (selectedOpdPatient?.visitId ?? "direct")}
                  patient={selectedOpdPatient ?? undefined}
                  wards={ipdWards}
                  beds={ipdBeds}
                  emergency={emergencyDirectIpd}
                  onEmergencyChange={(checked) => {
                    setEmergencyDirectIpd(checked);
                    setMessage("");
                  }}
                  onSubmit={registerIpdPatient}
                />
                {message && (
                  <p className={styles.actionMessage} role="status">{message}</p>
                )}
              </section>
            </div>

            <div className={styles.workflowColumn}>
              <section className={styles.panel} aria-labelledby="current-admissions-title">
                <div className={styles.panelHeading}>
                  <div>
                    <span className={styles.sectionLabel}>INPATIENT</span>
                    <h2 id="current-admissions-title">Current admissions</h2>
                  </div>
                  <span className={styles.countBadge}>{admissions.length}</span>
                </div>
                <label className={styles.searchBox}>
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="8.7" cy="8.7" r="5.7" />
                    <path d="m13 13 4.5 4.5" />
                  </svg>
                  <input
                    aria-label="Search current admissions"
                    onChange={(event) => setAdmissionsSearch(event.target.value)}
                    placeholder="Search by name, IP No., mobile, ward or bed"
                    value={admissionsSearch}
                  />
                </label>
                <AdmissionsBillingTable
                  admissions={currentAdmissionResults}
                  onRefresh={refreshRecords}
                  onDischarge={(row) => {
                    const originalAdmission = admissions.find(
                      (item) => item.admissionId === row.admissionId,
                    );
                    if (originalAdmission) void dischargePatient(originalAdmission);
                  }}
                />
              </section>
              <section className={styles.panel} aria-labelledby="discharge-history-title">
                <div className={styles.panelHeading}>
                  <div>
                    <span className={styles.sectionLabel}>RECENT RECORDS</span>
                    <h2 id="discharge-history-title">Discharge history</h2>
                  </div>
                  <span className={styles.countBadge}>{discharges.length}</span>
                </div>
                <label className={styles.searchBox}>
                  <svg viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <circle cx="8.7" cy="8.7" r="5.7" />
                    <path d="m13 13 4.5 4.5" />
                  </svg>
                  <input
                    aria-label="Search discharge history"
                    onChange={(event) => setDischargesSearch(event.target.value)}
                    placeholder="Search by name, IPD ID, phone, ward, or bed"
                    value={dischargesSearch}
                  />
                </label>
                <div className={styles.recordList}>
                  {dischargeResults.length ? (
                    dischargeResults.map((discharge) => (
                      <article className={styles.recordRow} key={discharge.id}>
                        <span className={styles.patientAvatar}>
                          {discharge.name.slice(0, 1)}
                        </span>
                        <span className={styles.recordIdentity}>
                          <strong>{discharge.name}</strong>
                          <small>
                            {discharge.id} · {discharge.source}
                            {discharge.opdId ? ` · ${discharge.opdId}` : ""}
                          </small>
                          {(discharge.ward || discharge.bedNo) && (
                            <small>
                              {discharge.ward ?? ""}
                              {discharge.bedNo ? ` · Bed ${discharge.bedNo}` : ""}
                            </small>
                          )}
                          {(discharge.referringDoctor || discharge.attenderName) && (
                            <small>
                              {discharge.referringDoctor
                                ? `Ref. Doctor: ${discharge.referringDoctor}`
                                : ""}
                              {discharge.referringDoctor && discharge.attenderName
                                ? " · "
                                : ""}
                              {discharge.attenderName
                                ? `Attender: ${discharge.attenderName}${discharge.attenderRelation ? ` · ${discharge.attenderRelation}` : ""}${discharge.attenderMobile ? ` · ${discharge.attenderMobile}` : ""}`
                                : ""}
                            </small>
                          )}
                        </span>
                        <span className={styles.recordDate}>
                          {discharge.dischargedAt}
                        </span>
                      </article>
                    ))
                  ) : (
                    <p className={styles.emptyState}>
                      {discharges.length
                        ? "No discharge records match this search."
                        : "No discharge history."}
                    </p>
                  )}
                </div>
              </section>
            </div>
          </div>
        </>
      )}

      <p className={styles.previewNote}>
        Patient registration, admissions, bills, payments, advance deposits and discharge history are connected to Supabase.
      </p>
    </div>
  );
}
