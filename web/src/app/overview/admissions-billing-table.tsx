"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createAdmissionBill,
  loadAdmissionBilling,
  loadIpdChargeOptions,
  recordAdmissionPayment,
  updateAdmissionPatient,
  type BillingBill,
  type BillingPayment,
  type IpdChargeOptions,
} from "@/lib/hospital/billing";
import styles from "./reception.module.css";

type AdmissionRow = {
  id: string;
  admissionId: string;
  patientId: string;
  patientNumber?: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  address: string;
  admittedAt: string;
  ward?: string;
  bedNo?: string;
};

type Props = {
  admissions: AdmissionRow[];
  onRefresh: () => Promise<void>;
  onDischarge: (admission: AdmissionRow) => void;
};

type ActiveDialog =
  | { type: "bill"; admission: AdmissionRow }
  | { type: "advance"; admission: AdmissionRow }
  | { type: "edit"; admission: AdmissionRow }
  | { type: "payment"; admission: AdmissionRow; bill: BillingBill }
  | null;

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0);

const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function AdmissionsBillingTable({ admissions, onRefresh, onDischarge }: Props) {
  const [bills, setBills] = useState<BillingBill[]>([]);
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState<ActiveDialog>(null);
  const [chargeOptions, setChargeOptions] = useState<IpdChargeOptions | null>(null);
  const [chargeOptionsLoading, setChargeOptionsLoading] = useState(false);
  const [printingBill, setPrintingBill] = useState<BillingBill | null>(null);

  const admissionIds = useMemo(() => admissions.map((item) => item.admissionId), [admissions]);

  const refreshBilling = useCallback(async () => {
    try {
      const result = await loadAdmissionBilling(admissionIds);
      setBills(result.bills.map((bill) => ({
        ...bill,
        subtotal: Number(bill.subtotal),
        discount: Number(bill.discount),
        tax: Number(bill.tax),
        total_amount: Number(bill.total_amount),
        items: bill.items.map((item) => ({
          ...item,
          quantity: Number(item.quantity),
          unit_price: Number(item.unit_price),
          line_total: Number(item.line_total),
        })),
      })));
      setPayments(result.payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })));
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to load billing records.");
    } finally {
      setLoading(false);
    }
  }, [admissionIds]);

  useEffect(() => {
    let active = true;
    loadAdmissionBilling(admissionIds)
      .then((result) => {
        if (!active) return;
        setBills(result.bills.map((bill) => ({
          ...bill,
          subtotal: Number(bill.subtotal),
          discount: Number(bill.discount),
          tax: Number(bill.tax),
          total_amount: Number(bill.total_amount),
          items: bill.items.map((item) => ({
            ...item,
            quantity: Number(item.quantity),
            unit_price: Number(item.unit_price),
            line_total: Number(item.line_total),
          })),
        })));
        setPayments(result.payments.map((payment) => ({ ...payment, amount: Number(payment.amount) })));
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load billing records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [admissionIds]);

  useEffect(() => {
    if (dialog?.type !== "bill") return;
    let active = true;
    loadIpdChargeOptions(dialog.admission.admissionId)
      .then((options) => { if (active) setChargeOptions(options); })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load master tariffs.");
      })
      .finally(() => { if (active) setChargeOptionsLoading(false); });
    return () => { active = false; };
  }, [dialog]);

  const billCountByAdmission = useMemo(() => {
    const map = new Map<string, BillingBill[]>();
    for (const bill of bills) {
      const current = map.get(bill.admission_id) ?? [];
      current.push(bill);
      map.set(bill.admission_id, current);
    }
    return map;
  }, [bills]);

  async function submitBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "bill") return;
    const form = new FormData(event.currentTarget);
    const discount = Number(form.get("discount") || 0);
    const tax = Number(form.get("tax") || 0);
    const items: Array<{ serviceName: string; description?: string; quantity: number; unitPrice: number }> = [];
    if (form.get("includeBed") === "on" && chargeOptions?.bed && chargeOptions.bed.dailyTariff > 0) {
      items.push({
        serviceName: "Bed / room rent",
        description: `Bed ${chargeOptions.bed.bedNumber}${chargeOptions.bed.bedType ? ` · ${chargeOptions.bed.bedType}` : ""} · ${chargeOptions.billableDays} day(s) × ${money(chargeOptions.bed.dailyTariff)}`,
        quantity: chargeOptions.billableDays,
        unitPrice: chargeOptions.bed.dailyTariff,
      });
    }
    const doctorId = String(form.get("doctorId") || "");
    if (form.get("includeDoctor") === "on" && doctorId) {
      const doctor = chargeOptions?.doctors.find((item) => item.id === doctorId);
      if (doctor && doctor.consultationFee > 0) {
        items.push({ serviceName: "Doctor consultation", description: doctor.name, quantity: 1, unitPrice: doctor.consultationFee });
      }
    }
    const serviceId = String(form.get("serviceId") || "");
    if (serviceId) {
      const service = chargeOptions?.services.find((item) => item.id === serviceId);
      const quantity = Number(form.get("serviceQuantity") || 1);
      if (service && Number.isFinite(quantity) && quantity > 0) {
        items.push({ serviceName: service.name, description: service.tariffName, quantity, unitPrice: service.amount });
      }
    } else {
      const serviceName = String(form.get("serviceName") || "").trim();
      const quantity = Number(form.get("quantity") || 1);
      const unitPrice = Number(form.get("unitPrice"));
      if (serviceName && Number.isFinite(quantity) && quantity > 0 && Number.isFinite(unitPrice) && unitPrice >= 0) {
        items.push({ serviceName, description: String(form.get("description") || ""), quantity, unitPrice });
      }
    }
    if (!items.length || !Number.isFinite(discount) || discount < 0 || !Number.isFinite(tax) || tax < 0) {
      setMessage("Select at least one configured charge or enter a valid manual charge, discount and tax.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const result = await createAdmissionBill({
        patientId: dialog.admission.patientId,
        admissionId: dialog.admission.admissionId,
        items,
        discount,
        tax,
        notes: String(form.get("notes") || ""),
      });
      setMessage(`Bill ${String(result.bill_number)} created successfully.`);
      setDialog(null);
      await refreshBilling();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create bill.");
    } finally {
      setSaving(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>, type: "advance" | "bill") {
    event.preventDefault();
    if (!dialog || (dialog.type !== "advance" && dialog.type !== "payment")) return;
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage("Enter an amount greater than zero.");
      return;
    }
    const admission = dialog.admission;
    setSaving(true);
    setMessage("");
    try {
      const result = await recordAdmissionPayment({
        type,
        patientId: admission.patientId,
        admissionId: admission.admissionId,
        amount,
        method: String(form.get("method") || "cash"),
        billId: dialog.type === "payment" ? dialog.bill.id : undefined,
        reference: String(form.get("reference") || ""),
        notes: String(form.get("notes") || ""),
      });
      setMessage(`Payment saved. Receipt: ${String(result.receipt_number)}`);
      setDialog(null);
      await refreshBilling();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to record payment.");
    } finally {
      setSaving(false);
    }
  }

  async function submitPatientEdit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "edit") return;
    const form = new FormData(event.currentTarget);
    const age = Number(form.get("age"));
    const name = String(form.get("name") || "").trim();
    if (!name || !Number.isInteger(age) || age < 0 || age > 125) {
      setMessage("Enter a valid patient name and age.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      await updateAdmissionPatient({
        patientId: dialog.admission.patientId,
        name,
        age,
        gender: String(form.get("gender") || ""),
        phone: String(form.get("phone") || ""),
        address: String(form.get("address") || ""),
      });
      setDialog(null);
      setMessage("Patient information updated.");
      await onRefresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update patient information.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className={styles.admissionsBilling}>
      {message && <p className={styles.actionMessage} role="status">{message}</p>}
      {loading && <p className={styles.emptyState}>Loading bills and payments…</p>}
      <div className={styles.admissionCards}>
        {admissions.map((admission) => {
          const patientBills = billCountByAdmission.get(admission.admissionId) ?? [];
          const totalBilled = patientBills.reduce((sum, bill) => sum + bill.total_amount, 0);
          const admissionPayments = payments.filter((payment) => payment.admission_id === admission.admissionId);
          const totalPaid = admissionPayments.reduce((sum, payment) => sum + payment.amount, 0);
          const balance = totalBilled - totalPaid;
          return (
            <article className={styles.admissionCard} key={admission.admissionId} aria-label={`Admission for ${admission.name}`}>
              <div className={styles.admissionCardHeader}>
                <div>
                  <span className={styles.admissionCardEyebrow}>PATIENT</span>
                  <h3>{admission.name}</h3>
                  <p>{admission.age} years · {admission.gender}</p>
                </div>
                <span className={styles.admissionId}>{admission.id}</span>
              </div>
              <div className={styles.admissionDetails}>
                <div><span>Registration no.</span><strong>{admission.patientNumber || "—"}</strong></div>
                <div><span>Ward / Bed</span><strong>{[admission.ward, admission.bedNo].filter(Boolean).join(" / ") || "Not assigned"}</strong></div>
                <div><span>Admitted on</span><strong>{dateTime(admission.admittedAt)}</strong></div>
                <div><span>Mobile</span><strong>{admission.phone || "Not provided"}</strong></div>
              </div>
              <section className={styles.admissionCardBilling} aria-label="Billing summary">
                <div className={styles.admissionCardBillingTop}>
                  <strong>Billing</strong>
                  <span>{patientBills.length} bill{patientBills.length === 1 ? "" : "s"}</span>
                </div>
                <div className={styles.admissionBillingTotals}>
                  <span>Billed <strong>{money(totalBilled)}</strong></span>
                  <span>Received <strong>{money(totalPaid)}</strong></span>
                  <span>Balance <strong>{balance >= 0 ? money(balance) : `${money(Math.abs(balance))} credit`}</strong></span>
                </div>
                {patientBills.map((bill) => (
                  <div className={styles.admissionBillItem} key={bill.id}>
                    <span>{bill.bill_number} · {money(bill.total_amount)}</span>
                    <small>{bill.status.replace("_", " ")}</small>
                    <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "payment", admission, bill })}>Receive payment</button>
                    <button className={styles.textButton} type="button" onClick={() => { setPrintingBill(bill); window.setTimeout(() => window.print(), 50); }}>Print A4 itemised bill</button>
                  </div>
                ))}
                <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "bill", admission })}>+ Add bill</button>
              </section>
              <div className={styles.admissionCardActions}>
                <button className={styles.admissionActionButton} type="button" onClick={() => setDialog({ type: "edit", admission })}>Edit patient</button>
                <button className={styles.admissionActionButton} type="button" aria-label={`Add advance for ${admission.name}`} onClick={() => setDialog({ type: "advance", admission })}>Add advance</button>
                <button className={styles.admissionDischargeButton} type="button" onClick={() => onDischarge(admission)}>Discharge</button>
              </div>
            </article>
          );
        })}
        {!admissions.length && <p className={styles.emptyState}>No current admissions.</p>}
      </div>
      {payments.length > 0 && (
        <section className={styles.paymentHistory}>
          <h3>Recent payment receipts</h3>
          {payments.slice(0, 12).map((payment) => (
            <div className={styles.paymentHistoryRow} key={payment.id}>
              <span><strong>{payment.receipt_number}</strong><small>{payment.payment_type} · {dateTime(payment.paid_at)}</small></span>
              <strong>{money(payment.amount)}</strong>
            </div>
          ))}
        </section>
      )}

      {printingBill && (() => {
        const admission = admissions.find((item) => item.admissionId === printingBill.admission_id);
        const billPayments = payments.filter((payment) => payment.bill_id === printingBill.id);
        return (
          <section className={styles.printDocument} data-print-page="ipd">
            <div className={styles.printDocumentHeading}><strong>ATHARVA CHEST HOSPITAL</strong><span>INPATIENT ITEMISED BILL</span></div>
            <div className={styles.printPatientDetails}>
              <span><b>Patient:</b> {admission?.name ?? "—"}</span><span><b>IP No.:</b> {admission?.id ?? "—"}</span>
              <span><b>Patient No.:</b> {admission?.patientNumber ?? "—"}</span><span><b>Age / Gender:</b> {admission ? `${admission.age} / ${admission.gender}` : "—"}</span>
              <span><b>Ward / Bed:</b> {[admission?.ward, admission?.bedNo].filter(Boolean).join(" / ") || "—"}</span>
              <span><b>Bill No.:</b> {printingBill.bill_number}</span><span><b>Bill Date:</b> {dateTime(printingBill.bill_date)}</span>
            </div>
            <table className={styles.printItemsTable}><thead><tr><th>#</th><th>Description / Service</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
              <tbody>{printingBill.items.map((item,index)=><tr key={item.id}><td>{index+1}</td><td>{item.service_name}{item.description ? <small>{item.description}</small> : null}</td><td>{item.quantity}</td><td>{money(item.unit_price)}</td><td>{money(item.line_total)}</td></tr>)}</tbody>
            </table>
            <div className={styles.printTotals}><p>Subtotal: <b>{money(printingBill.subtotal)}</b></p><p>Discount: <b>{money(printingBill.discount)}</b></p><p>Tax: <b>{money(printingBill.tax)}</b></p><p className={styles.printGrandTotal}>Grand Total: <b>{money(printingBill.total_amount)}</b></p></div>
            <h3 className={styles.printSubheading}>Payment history</h3>
            {billPayments.length ? <table className={styles.printItemsTable}><thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Reference</th><th>Amount</th></tr></thead><tbody>{billPayments.map(payment=><tr key={payment.id}><td>{payment.receipt_number}</td><td>{dateTime(payment.paid_at)}</td><td>{payment.payment_method.toUpperCase().replace("_"," ")}</td><td>{payment.transaction_reference || "—"}</td><td>{money(payment.amount)}</td></tr>)}</tbody></table> : <p>No payments recorded.</p>}
            <div className={styles.printSignature}><span>Patient / Attender Signature</span><span>Authorised Signatory</span></div>
          </section>
        );
      })()}
      {dialog && (
        <div className={styles.billingDialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDialog(null); }}>
          <section className={styles.billingDialog} role="dialog" aria-modal="true" aria-labelledby="admission-billing-dialog-title">
            <div className={styles.panelHeading}>
              <div>
                <span className={styles.sectionLabel}>{dialog.type === "edit" ? "PATIENT DETAILS" : dialog.type === "bill" ? "NEW IPD BILL" : dialog.type === "advance" ? "ADVANCE DEPOSIT" : "BILL PAYMENT"}</span>
                <h2 id="admission-billing-dialog-title">{dialog.type === "edit" ? "Edit patient information" : dialog.type === "bill" ? "Create bill" : dialog.type === "advance" ? "Record advance payment" : `Receive payment · ${dialog.bill.bill_number}`}</h2>
              </div>
              <button className={styles.textButton} type="button" disabled={saving} onClick={() => setDialog(null)}>Close</button>
            </div>
            <p className={styles.registrationRule}>{dialog.admission.name} · {dialog.admission.id}</p>
            {dialog.type === "bill" && (
              <form className={styles.registrationForm} onSubmit={submitBill}>
                {chargeOptionsLoading && <p className={styles.registrationRule}>Loading bed, doctor and service tariffs…</p>}
                {chargeOptions?.bed && (
                  <label className={styles.field}>
                    <span><input name="includeBed" type="checkbox" defaultChecked={chargeOptions.bed.dailyTariff > 0} /> Include bed rent · {chargeOptions.bed.bedNumber}</span>
                    <strong>{money(chargeOptions.bed.dailyTariff)} / day × {chargeOptions.billableDays} day(s) = {money(chargeOptions.bed.dailyTariff * chargeOptions.billableDays)}</strong>
                  </label>
                )}
                {chargeOptions && chargeOptions.doctors.length > 0 && (
                  <>
                    <label className={styles.field}><span><input name="includeDoctor" type="checkbox" /> Include doctor consultation fee</span></label>
                    <label className={styles.field}>Doctor<select name="doctorId" defaultValue={chargeOptions.doctors.find((doctor) => doctor.name.toLowerCase() === (chargeOptions.referringDoctor || "").toLowerCase())?.id || ""}>
                      <option value="">Select doctor</option>
                      {chargeOptions.doctors.map((doctor) => <option key={doctor.id} value={doctor.id}>{doctor.name} · {money(doctor.consultationFee)}</option>)}
                    </select></label>
                  </>
                )}
                {chargeOptions && chargeOptions.services.length > 0 ? (
                  <div className={styles.formRow}>
                    <label className={styles.field}>Configured service / tariff<select name="serviceId" defaultValue="">
                      <option value="">No service selected</option>
                      {chargeOptions.services.map((service) => <option key={service.id} value={service.id}>{service.name} · {service.tariffName} · {money(service.amount)}</option>)}
                    </select></label>
                    <label className={styles.field}>Qty<input name="serviceQuantity" type="number" min="0.01" step="0.01" defaultValue="1" /></label>
                  </div>
                ) : (
                  <>
                    <label className={styles.field}>Service / charge<input name="serviceName" placeholder="Enter a charge not configured in master" /></label>
                    <label className={styles.field}>Description (optional)<input name="description" /></label>
                    <div className={styles.formRow}>
                      <label className={styles.field}>Quantity<input name="quantity" type="number" min="0.01" step="0.01" defaultValue="1" /></label>
                      <label className={styles.field}>Rate (₹)<input name="unitPrice" type="number" min="0" step="0.01" /></label>
                    </div>
                  </>
                )}
                <div className={styles.formRow}>
                  <label className={styles.field}>Discount (₹)<input name="discount" type="number" min="0" step="0.01" defaultValue="0" /></label>
                  <label className={styles.field}>Tax (₹)<input name="tax" type="number" min="0" step="0.01" defaultValue="0" /></label>
                </div>
                <label className={styles.field}>Notes<textarea name="notes" rows={2} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving || chargeOptionsLoading}>{saving ? "Saving…" : "Create bill"}</button>
              </form>
            )}
            {(dialog.type === "advance" || dialog.type === "payment") && (
              <form className={styles.registrationForm} onSubmit={(event) => submitPayment(event, dialog.type === "advance" ? "advance" : "bill")}>
                {dialog.type === "payment" && <p className={styles.registrationRule}>Bill total: {money(dialog.bill.total_amount)} · Current bill status: {dialog.bill.status.replace("_", " ")}</p>}
                <label className={styles.field}>Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
                <label className={styles.field}>Payment method<select name="method" defaultValue="cash"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label>
                <label className={styles.field}>Transaction reference (optional)<input name="reference" /></label>
                <label className={styles.field}>Notes (optional)<textarea name="notes" rows={2} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving}>{saving ? "Saving…" : dialog.type === "advance" ? "Save advance and receipt" : "Save payment and receipt"}</button>
              </form>
            )}
            {dialog.type === "edit" && (
              <form className={styles.registrationForm} onSubmit={submitPatientEdit}>
                <label className={styles.field}>Patient name<input name="name" defaultValue={dialog.admission.name} required /></label>
                <div className={styles.formRow}>
                  <label className={styles.field}>Age<input name="age" type="number" min="0" max="125" defaultValue={dialog.admission.age} required /></label>
                  <label className={styles.field}>Gender<select name="gender" defaultValue={dialog.admission.gender}><option>Female</option><option>Male</option><option>Other</option><option>Prefer not to say</option></select></label>
                </div>
                <label className={styles.field}>Mobile number<input name="phone" type="tel" defaultValue={dialog.admission.phone} /></label>
                <label className={styles.field}>Address<textarea name="address" rows={3} defaultValue={dialog.admission.address} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving}>{saving ? "Saving…" : "Save patient details"}</button>
              </form>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
