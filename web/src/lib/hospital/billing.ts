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
    bills: billRows.map((bill) => ({\n      ...bill,\n      subtotal: Number(bill.subtotal),\n      discount: Number(bill.discount),\n      tax: Number(bill.tax),\n      total_amount: Number(bill.total_amount),\n      items: (itemsByBill.get(bill.id) ?? []).map((item) => ({\n        ...item, quantity: Number(item.quantity), unit_price: Number(item.unit_price), line_total: Number(item.line_total),\n      })),\n    })),
    payments: ((paymentResult.data ?? []) as BillingPayment[]).map((payment) => ({ ...payment, amount: Number(payment.amount) })),
  };
}

export async function createAdmissionBill(input: {
  patientId: string;
  admissionId: string;
  serviceName: string;
  description?: string;
  quantity: number;
  unitPrice: number;
  discount: number;
  tax: number;
  notes?: string;
}) {
  const { data, error } = await createClient().rpc("create_bill", {
    p_items: [{
      service_name: input.serviceName,
      description: input.description || null,
      quantity: input.quantity,
      unit_price: input.unitPrice,
    }],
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
