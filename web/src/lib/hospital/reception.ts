import { createClient } from "@/lib/supabase/browser";

export type PatientInput = {
  name: string;
  age: number;
  gender: string;
  address: string;
  phone: string;
};

export type IpdInput = PatientInput & {
  admissionDate: string;
  admissionTime: string;
  referringDoctor: string;
  ward: string;
  bedNo: string;
  attenderName: string;
  attenderRelation: string;
  attenderMobile: string;
  attenderAddress: string;
  emergency: boolean;
};

export type OpdPatientRecord = PatientInput & {
  id: string;
  patientId: string;
  visitId: string;
  patientNumber: string;
  visitAt: string;
};

export type AdmissionRecord = PatientInput & {
  id: string;
  patientNumber: string;
  admissionId: string;
  patientId: string;
  opdId?: string;
  source: "OPD" | "Direct" | "Emergency";
  admittedAt: string;
  dischargedAt?: string;
  referringDoctor?: string;
  ward?: string;
  bedNo?: string;
  attenderName?: string;
  attenderRelation?: string;
  attenderMobile?: string;
  attenderAddress?: string;
};

type VisitRow = { id: string; opd_number: string; patient_id: string; visit_at: string };
type AdmissionRow = {
  id: string; ip_number: string; patient_id: string; opd_visit_id: string | null;
  admission_source: string; admitted_at: string; discharged_at: string | null;
  referring_doctor: string | null; ward_name: string | null; bed_number: string | null;
  attender_name: string; attender_relation: string; attender_mobile: string; attender_address: string;
  status: string;
};

type PatientRow = {
  id: string;
  patient_number: string;
  full_name: string;
  age: number | null;
  gender: string | null;
  address: string | null;
  phone: string | null;
};

function toPatient(row: PatientRow): PatientInput {
  return {
    name: row.full_name,
    age: row.age ?? 0,
    gender: row.gender ?? "",
    address: row.address ?? "",
    phone: row.phone ?? "",
  };
}

function throwIfError(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function loadReceptionRecords(): Promise<{
  opdPatients: OpdPatientRecord[];
  admissions: AdmissionRecord[];
  discharges: AdmissionRecord[];
}> {
  const supabase = createClient();
  const [patientsResult, visitsResult, admissionsResult] = await Promise.all([
    supabase
      .from("patients")
      .select("id, patient_number, full_name, age, gender, address, phone")
      .order("created_at", { ascending: false })
      .limit(1000),
    supabase
      .from("opd_visits")
      .select("id, opd_number, patient_id, visit_at")
      .order("visit_at", { ascending: false })
      .limit(1000),
    supabase
      .from("admissions")
      .select(
        "id, ip_number, patient_id, opd_visit_id, admission_source, admitted_at, discharged_at, referring_doctor, ward_name, bed_number, attender_name, attender_relation, attender_mobile, attender_address, status",
      )
      .order("admitted_at", { ascending: false })
      .limit(1000),
  ]);

  throwIfError(patientsResult.error);
  throwIfError(visitsResult.error);
  throwIfError(admissionsResult.error);

  const patients = new Map(
    ((patientsResult.data ?? []) as PatientRow[]).map((patient) => [
      patient.id,
      patient,
    ]),
  );

  const visits = (visitsResult.data ?? []) as VisitRow[];
  const visitsById = new Map(visits.map((visit) => [visit.id, visit]));
  const opdPatients: OpdPatientRecord[] = visits
    .flatMap((visit) => {
      const patient = patients.get(visit.patient_id);
      if (!patient) return [];
      return [{
        ...toPatient(patient),
        id: visit.opd_number,
        patientId: patient.id,
        visitId: visit.id,
        patientNumber: patient.patient_number,
        visitAt: visit.visit_at,
      }];
    });

  const mapAdmission = (row: AdmissionRow): AdmissionRecord | null => {
    const patient = patients.get(row.patient_id);
    if (!patient) return null;
    const opdNumber = row.opd_visit_id
      ? visitsById.get(row.opd_visit_id)?.opd_number
      : undefined;
    return {
      ...toPatient(patient),
      id: row.ip_number,
      patientNumber: patient.patient_number,
      admissionId: row.id,
      patientId: patient.id,
      ...(opdNumber ? { opdId: opdNumber } : {}),
      source: row.admission_source as AdmissionRecord["source"],
      admittedAt: row.admitted_at,
      ...(row.discharged_at ? { dischargedAt: row.discharged_at } : {}),
      ...(row.referring_doctor ? { referringDoctor: row.referring_doctor } : {}),
      ...(row.ward_name ? { ward: row.ward_name } : {}),
      ...(row.bed_number ? { bedNo: row.bed_number } : {}),
      attenderName: row.attender_name,
      attenderRelation: row.attender_relation,
      attenderMobile: row.attender_mobile,
      attenderAddress: row.attender_address,
    };
  };

  const allAdmissions: AdmissionRecord[] = ((admissionsResult.data ?? []) as AdmissionRow[])
    .flatMap((row) => {
      const record = mapAdmission(row);
      return record ? [record] : [];
    });

  const statusByAdmissionId = new Map(
    ((admissionsResult.data ?? []) as AdmissionRow[]).map((row) => [row.id, row.status]),
  );

  return {
    opdPatients,
    admissions: allAdmissions.filter((record) => statusByAdmissionId.get(record.admissionId) === "admitted"),
    discharges: allAdmissions.filter((record) => statusByAdmissionId.get(record.admissionId) === "discharged"),
  };
}

export async function registerOpdPatient(input: PatientInput) {
  const { data, error } = await createClient().rpc("register_opd_patient", {
    p_name: input.name,
    p_age: input.age,
    p_gender: input.gender,
    p_address: input.address,
    p_phone: input.phone || null,
  });
  throwIfError(error);
  return data as Record<string, unknown>;
}

export async function updateOpdPatient(input: {
  patientId: string; name: string; age: number; gender: string; address: string; phone: string;
}) {
  const { data, error } = await createClient().from("patients").update({
    full_name: input.name.trim(), age: input.age, gender: input.gender.trim(),
    address: input.address.trim(), phone: input.phone.trim() || null,
    updated_at: new Date().toISOString(),
  }).eq("id", input.patientId).select("id").single();
  throwIfError(error);
  if (!data) throw new Error("Patient record was not updated.");
}

export async function registerDirectIpdPatient(input: IpdInput) {
  const { data, error } = await createClient().rpc("register_direct_ipd_patient", {
    p_name: input.name,
    p_age: input.age,
    p_gender: input.gender,
    p_address: input.address,
    p_phone: input.phone || null,
    p_admission_date: input.admissionDate,
    p_admission_time: input.admissionTime,
    p_referring_doctor: input.referringDoctor || null,
    p_ward_name: input.ward,
    p_bed_number: input.bedNo || null,
    p_attender_name: input.attenderName,
    p_attender_relation: input.attenderRelation,
    p_attender_mobile: input.attenderMobile,
    p_attender_address: input.attenderAddress,
    p_emergency: input.emergency,
  });
  throwIfError(error);
  return data as Record<string, unknown>;
}

export async function admitExistingOpdPatient(input: {
  patientId: string;
  visitId: string;
  admissionDate: string;
  admissionTime: string;
  referringDoctor: string;
  ward: string;
  bedNo: string;
  attenderName: string;
  attenderRelation: string;
  attenderMobile: string;
  attenderAddress: string;
}) {
  const { data, error } = await createClient().rpc(
    "admit_existing_opd_patient",
    {
      p_patient_id: input.patientId,
      p_opd_visit_id: input.visitId,
      p_admission_date: input.admissionDate,
      p_admission_time: input.admissionTime,
      p_referring_doctor: input.referringDoctor || null,
      p_ward_name: input.ward || null,
      p_bed_number: input.bedNo || null,
      p_attender_name: input.attenderName,
      p_attender_relation: input.attenderRelation,
      p_attender_mobile: input.attenderMobile,
      p_attender_address: input.attenderAddress,
    },
  );
  throwIfError(error);
  return data as Record<string, unknown>;
}

export async function dischargeAdmission(admissionId: string, notes = "") {
  const { data, error } = await createClient().rpc("discharge_ipd_patient", {
    p_admission_id: admissionId,
    p_discharge_notes: notes || null,
  });
  throwIfError(error);
  return data as Record<string, unknown>;
}


export type IpdWardOption = { id: string; name: string };
export type IpdBedOption = { id: string; wardId: string; bedNumber: string };

export async function loadIpdMasterOptions(): Promise<{ wards: IpdWardOption[]; beds: IpdBedOption[] }> {
  const client = createClient();
  const [wardsResult, bedsResult] = await Promise.all([
    client.from("wards").select("id,name").eq("is_active", true).order("name"),
    client.from("beds").select("id,ward_id,bed_number").eq("is_active", true).eq("status", "available").order("bed_number"),
  ]);
  throwIfError(wardsResult.error);
  throwIfError(bedsResult.error);
  return {
    wards: (wardsResult.data ?? []) as IpdWardOption[],
    beds: ((bedsResult.data ?? []) as Array<{id:string;ward_id:string;bed_number:string}>).map((row) => ({
      id: row.id, wardId: row.ward_id, bedNumber: row.bed_number,
    })),
  };
}
