import { createClient } from "@/lib/supabase/browser";

export type BillingItem = {
  id: string;
  service_name: string;
  description: string | null;
  quantity: number;
  unit_price: number;
  line_total: number;
};

export type BillingBill = {
  id: string;
  bill_number: string;
  patient_id: string;
  admission_id: string;
  bill_date: string;
  subtotal: number;
  discount: number;
  tax: number;
  total_amount: number;
  status: string;
  items: BillingItem[];
};

export type BillingPayment = {
  id: string;
  receipt_number: string;
  patient_id: string;
  bill_id: string | null;
  admission_id: string | null;
  payment_type: string;
  amount: number;
  payment_method: string;
  transaction_reference?: string | null;
  paid_at: string;
  notes: string | null;
};

function fail(error: { message: string } | null) {
  if (error) throw new Error(error.message);
}

export async function loadAdmissionBilling(admissionIds: string[]) {
  if (!admissionIds.length) return { bills: [] as BillingBill[], payments: [] as BillingPayment[] };
  const supabase = createClient();
  const billResult = await supabase
    .from("bills")
    .select("id,bill_number,patient_id,admission_id,bill_date,subtotal,discount,tax,total_amount,status")
    .in("admission_id", admissionIds)
    .order("bill_date", { ascending: false });
  fail(billResult.error);

  const billRows = (billResult.data ?? []) as Omit<BillingBill, "items">[];
  const billIds = billRows.map((bill) => bill.id);
  const [itemResult, paymentResult] = await Promise.all([
    billIds.length
      ? supabase.from("bill_items").select("id,bill_id,service_name,description,quantity,unit_price,line_total").in("bill_id", billIds)
      : Promise.resolve({ data: [], error: null }),
    supabase
      .from("payments")
      .select("id,receipt_number,patient_id,bill_id,admission_id,payment_type,amount,payment_method,paid_at,notes")
      .in("admission_id", admissionIds)
      .order("paid_at", { ascending: false }),
  ]);
  fail(itemResult.error);
  fail(paymentResult.error);

  const itemsByBill = new Map<string, BillingItem[]>();
  for (const item of (itemResult.data ?? []) as (BillingItem & { bill_id: string })[]) {
    const current = itemsByBill.get(item.bill_id) ?? [];
    current.push(item);
    itemsByBill.set(item.bill_id, current);
  }

  return {
    bills: billRows.map((bill) => ({
      ...bill,
      subtotal: Number(bill.subtotal),
      discount: Number(bill.discount),
      tax: Number(bill.tax),
      total_amount: Number(bill.total_amount),
      items: (itemsByBill.get(bill.id) ?? []).map((item) => ({
        ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), line_total: Number(item.line_total),
      })),
    })),
    payments: ((paymentResult.data ?? []) as BillingPayment[]).map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  };
}


export type IpdChargeOptions = {
  bed: { bedNumber: string; bedType: string | null; dailyTariff: number } | null;
  billableDays: number;
  doctors: Array<{ id: string; name: string; consultationFee: number }>;
  services: Array<{ id: string; name: string; tariffName: string; amount: number; effectiveFrom: string }>;
  referringDoctor: string | null;
};

export async function loadIpdChargeOptions(admissionId: string): Promise<IpdChargeOptions> {
  const client = createClient();
  const { data: admission, error: admissionError } = await client
    .from("admissions")
    .select("bed_id,admitted_at,referring_doctor")
    .eq("id", admissionId)
    .single();
  fail(admissionError);
  const admittedAt = new Date(admission.admitted_at as string);
  const now = new Date();
  const billableDays = Math.max(1, Math.ceil((now.getTime() - admittedAt.getTime()) / 86_400_000));
  const [bedResult, doctorResult, serviceResult] = await Promise.all([
    admission.bed_id
      ? client.from("beds").select("bed_number,bed_type,daily_tariff").eq("id", admission.bed_id).maybeSingle()
      : Promise.resolve({ data: null, error: null }),
    client.from("hospital_doctors").select("id,name,consultation_fee").eq("is_active", true).order("name"),
    client.from("hospital_service_tariffs")
      .select("id,service_id,tariff_name,amount,effective_from,hospital_services!inner(name,is_active)")
      .eq("is_active", true)
      .eq("hospital_services.is_active", true)
      .lte("effective_from", now.toISOString().slice(0, 10))
      .order("effective_from", { ascending: false }),
  ]);
  fail(bedResult.error);
  fail(doctorResult.error);
  fail(serviceResult.error);
  const serviceRows = (serviceResult.data ?? []) as Array<{
    id: string; service_id: string; tariff_name: string; amount: number; effective_from: string;
    hospital_services: { name: string; is_active: boolean } | Array<{ name: string; is_active: boolean }>;
  }>;
  const latestByTariff = new Map<string, IpdChargeOptions["services"][number]>();
  for (const row of serviceRows) {
    const service = Array.isArray(row.hospital_services) ? row.hospital_services[0] : row.hospital_services;
    const tariffKey = `${row.service_id}:${row.tariff_name.toLowerCase()}`;
    if (!service || latestByTariff.has(tariffKey)) continue;
    latestByTariff.set(tariffKey, {
      id: row.id, name: service.name, tariffName: row.tariff_name,
      amount: Number(row.amount), effectiveFrom: row.effective_from,
    });
  }
  return {
    bed: bedResult.data ? {
      bedNumber: bedResult.data.bed_number as string,
      bedType: (bedResult.data.bed_type as string | null) ?? null,
      dailyTariff: Number(bedResult.data.daily_tariff),
    } : null,
    billableDays,
    doctors: ((doctorResult.data ?? []) as Array<{ id: string; name: string; consultation_fee: number }>).map((row) => ({
      id: row.id, name: row.name, consultationFee: Number(row.consultation_fee),
    })),
    services: [...latestByTariff.values()],
    referringDoctor: (admission.referring_doctor as string | null) ?? null,
  };
}

export async function createAdmissionBill(input: {
  patientId: string;
  admissionId: string;
  items: Array<{ serviceName: string; description?: string; quantity: number; unitPrice: number }>;
  discount: number;
  tax: number;
  notes?: string;
}) {
  if (!input.items.length) throw new Error("Add at least one charge before creating the bill.");
  const { data, error } = await createClient().rpc("create_bill", {
    p_items: input.items.map((item) => ({
      service_name: item.serviceName,
      description: item.description || null,
      quantity: item.quantity,
      unit_price: item.unitPrice,
    })),
    p_department: "IPD",
    p_patient_id: input.patientId,
    p_opd_visit_id: null,
    p_admission_id: input.admissionId,
    p_discount: input.discount,
    p_tax: input.tax,
    p_notes: input.notes || null,
  });
  fail(error);
  return data as Record<string, unknown>;
}

export async function recordAdmissionPayment(input: {
  type: "bill" | "advance";
  patientId: string;
  admissionId: string;
  amount: number;
  method: string;
  billId?: string;
  reference?: string;
  notes?: string;
}) {
  const { data, error } = await createClient().rpc("record_patient_payment", {
    p_payment_type: input.type,
    p_patient_id: input.patientId,
    p_amount: input.amount,
    p_payment_method: input.method,
    p_bill_id: input.billId ?? null,
    p_admission_id: input.admissionId,
    p_transaction_reference: input.reference || null,
    p_notes: input.notes || null,
  });
  fail(error);
  return data as Record<string, unknown>;
}

export async function updateAdmissionPatient(input: {
  patientId: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  address: string;
}) {
  const { data, error } = await createClient()
    .from("patients")
    .update({
      full_name: input.name.trim(),
      age: input.age,
      gender: input.gender.trim(),
      phone: input.phone.trim() || null,
      address: input.address.trim(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.patientId)
    .select("id")
    .single();
  fail(error);
  if (!data) throw new Error("Patient record was not updated.");
}


export type OpdBillingBill = Omit<BillingBill, "admission_id"> & {
  admission_id: null;
  opd_visit_id: string;
};

export async function loadOpdBilling(opdVisitIds: string[]) {
  if (!opdVisitIds.length) return { bills: [] as OpdBillingBill[], payments: [] as BillingPayment[] };
  const supabase = createClient();
  const billResult = await supabase
    .from("bills")
    .select("id,bill_number,patient_id,opd_visit_id,bill_date,subtotal,discount,tax,total_amount,status")
    .in("opd_visit_id", opdVisitIds)
    .eq("department", "OPD")
    .order("bill_date", { ascending: false });
  fail(billResult.error);
  const billRows = (billResult.data ?? []) as Array<Omit<OpdBillingBill, "items">>;
  const billIds = billRows.map((bill) => bill.id);
  const [itemResult, paymentResult] = await Promise.all([
    billIds.length
      ? supabase.from("bill_items").select("id,bill_id,service_name,description,quantity,unit_price,line_total").in("bill_id", billIds)
      : Promise.resolve({ data: [], error: null }),
    billIds.length
      ? supabase.from("payments").select("id,receipt_number,patient_id,bill_id,admission_id,payment_type,amount,payment_method,transaction_reference,paid_at,notes").in("bill_id", billIds).order("paid_at", { ascending: false })
      : Promise.resolve({ data: [], error: null }),
  ]);
  fail(itemResult.error);
  fail(paymentResult.error);
  const itemsByBill = new Map<string, BillingItem[]>();
  for (const item of (itemResult.data ?? []) as (BillingItem & { bill_id: string })[]) {
    const current = itemsByBill.get(item.bill_id) ?? [];
    current.push(item);
    itemsByBill.set(item.bill_id, current);
  }
  return {
    bills: billRows.map((bill) => ({
      ...bill,
      subtotal: Number(bill.subtotal), discount: Number(bill.discount), tax: Number(bill.tax),
      total_amount: Number(bill.total_amount),
      items: (itemsByBill.get(bill.id) ?? []).map((item) => ({
        ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), line_total: Number(item.line_total),
      })),
    })),
    payments: ((paymentResult.data ?? []) as BillingPayment[]).map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  };
}

export async function createOpdBill(input: {
  patientId: string;
  visitId: string;
  items: Array<{ serviceName: string; description?: string; quantity: number; unitPrice: number }>;
  discount: number;
  tax: number;
  notes?: string;
}) {
  if (!input.items.length) throw new Error("Add at least one charge before creating the OPD bill.");
  const { data, error } = await createClient().rpc("create_bill", {
    p_items: input.items.map((item) => ({
      service_name: item.serviceName, description: item.description || null,
      quantity: item.quantity, unit_price: item.unitPrice,
    })),
    p_department: "OPD",
    p_patient_id: input.patientId,
    p_opd_visit_id: input.visitId,
    p_admission_id: null,
    p_discount: input.discount,
    p_tax: input.tax,
    p_notes: input.notes || null,
  });
  fail(error);
  return data as Record<string, unknown>;
}

export async function recordOpdBillPayment(input: {
  patientId: string; billId: string; amount: number; method: string;
  reference?: string; notes?: string;
}) {
  const { data, error } = await createClient().rpc("record_patient_payment", {
    p_payment_type: "bill",
    p_patient_id: input.patientId,
    p_amount: input.amount,
    p_payment_method: input.method,
    p_bill_id: input.billId,
    p_admission_id: null,
    p_transaction_reference: input.reference || null,
    p_notes: input.notes || null,
  });
  fail(error);
  return data as Record<string, unknown>;
}
