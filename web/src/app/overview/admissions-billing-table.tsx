"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createAdmissionBill,
  loadAdmissionBilling,
  recordAdmissionPayment,
  updateAdmissionPatient,
  type BillingBill,
  type BillingPayment,
} from "@/lib/hospital/billing";
import styles from "./reception.module.css";

type AdmissionRow = {
  id: string;
  admissionId: string;
  patientId: string;
  patientNumber?: string;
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
    const quantity = Number(form.get("quantity"));
    const unitPrice = Number(form.get("unitPrice"));
    const discount = Number(form.get("discount") || 0);
    const tax = Number(form.get("tax") || 0);
    const serviceName = String(form.get("serviceName") || "").trim();
    if (!serviceName || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 || discount < 0 || tax < 0) {
      setMessage("Enter a service, valid quantity and non-negative amounts.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const result = await createAdmissionBill({
        patientId: dialog.admission.patientId,
        admissionId: dialog.admission.admissionId,
        serviceName,
        description: String(form.get("description") || ""),
        quantity,
        unitPrice,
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
      <div className={styles.admissionsTableWrap}>
        <table className={styles.admissionsTable}>
          <thead>
            <tr>
              <th>Reg No./IP NO.</th>
              <th>Patient info</th>
              <th>Ward/Bed</th>
              <th>DOA</th>
              <th>Mobile no.</th>
              <th>Bills</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            {admissions.map((admission) => {
              const patientBills = billCountByAdmission.get(admission.admissionId) ?? [];
              const totalBilled = patientBills.reduce((sum, bill) => sum + bill.total_amount, 0);
              const admissionPayments = payments.filter((payment) => payment.admission_id === admission.admissionId);
              const totalPaid = admissionPayments.reduce((sum, payment) => sum + payment.amount, 0);
              const balance = totalBilled - totalPaid;
              return (
                <tr key={admission.admissionId}>
                  <td><strong>{admission.patientNumber ? `${admission.patientNumber} / ` : ""}{admission.id}</strong></td>
                  <td>
                    <strong>{admission.name}</strong>
                    <small>{admission.age} years · {admission.gender}</small>
                  </td>
                  <td>{admission.ward || "—"}{admission.bedNo ? ` / ${admission.bedNo}` : ""}</td>
                  <td>{dateTime(admission.admittedAt)}</td>
                  <td>{admission.phone || "—"}</td>
                  <td>
                    <div className={styles.admissionBillCell}>
                      <strong>{patientBills.length} bill{patientBills.length === 1 ? "" : "s"}</strong>
                      <small>{money(totalBilled)} billed</small>
                      <small>{money(totalPaid)} received</small>
                      <small>{balance >= 0 ? `${money(balance)} balance` : `${money(Math.abs(balance))} credit`}</small>
                      <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "bill", admission })}>+ Add bill</button>
                      {patientBills.map((bill) => (
                        <div className={styles.admissionBillItem} key={bill.id}>
                          <span>{bill.bill_number} · {money(bill.total_amount)}</span>
                          <small>{bill.status.replace("_", " ")}</small>
                          <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "payment", admission, bill })}>Receive payment</button>
                        </div>
                      ))}
                      <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "bill", admission })}>+ Add bill</button>
                    </div>
                  </td>
                  <td>
                    <div className={styles.admissionActions}>
                      <button className={styles.iconAction} type="button" aria-label={`Edit ${admission.name}`} title="Edit patient" onClick={() => setDialog({ type: "edit", admission })}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>
                      </button>
                      <button className={styles.iconAction} type="button" aria-label={`Add advance for ${admission.name}`} title="Add advance" onClick={() => setDialog({ type: "advance", admission })}>
                        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>
                      </button>
                      <button className={styles.textButton} type="button" onClick={() => onDischarge(admission)}>Discharge</button>

                    </div>
                  </td>
                </tr>
              );
            })}
            {!admissions.length && <tr><td colSpan={7} className={styles.emptyState}>No current admissions.</td></tr>}
          </tbody>
        </table>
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
                <label className={styles.field}>Service / charge<input name="serviceName" required placeholder="Room rent, consultation, procedure…" /></label>
                <label className={styles.field}>Description (optional)<input name="description" /></label>
                <div className={styles.formRow}>
                  <label className={styles.field}>Quantity<input name="quantity" type="number" min="0.01" step="0.01" defaultValue="1" required /></label>
                  <label className={styles.field}>Rate (₹)<input name="unitPrice" type="number" min="0" step="0.01" required /></label>
                </div>
                <div className={styles.formRow}>
                  <label className={styles.field}>Discount (₹)<input name="discount" type="number" min="0" step="0.01" defaultValue="0" /></label>
                  <label className={styles.field}>Tax (₹)<input name="tax" type="number" min="0" step="0.01" defaultValue="0" /></label>
                </div>
                <label className={styles.field}>Notes<textarea name="notes" rows={2} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving}>{saving ? "Saving…" : "Create bill"}</button>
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
