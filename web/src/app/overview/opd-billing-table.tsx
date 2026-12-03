"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import {
  createOpdBill,
  loadOpdBilling,
  recordOpdBillPayment,
  type BillingBill,
  type BillingPayment,
  type OpdBillingBill,
} from "@/lib/hospital/billing";
import styles from "./reception.module.css";

type OpdVisit = {
  id: string;
  visitId: string;
  patientId: string;
  patientNumber: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  visitAt: string;
};

type Dialog =
  | { type: "bill"; visit: OpdVisit }
  | { type: "payment"; visit: OpdVisit; bill: OpdBillingBill }
  | null;

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 2 }).format(Number(value) || 0);

const dateTime = (value: string) =>
  new Date(value).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" });

export default function OpdBillingTable({ visits }: { visits: OpdVisit[] }) {
  const [bills, setBills] = useState<OpdBillingBill[]>([]);
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [dialog, setDialog] = useState<Dialog>(null);
  const [printingBill, setPrintingBill] = useState<OpdBillingBill | null>(null);
  const [printingVisit, setPrintingVisit] = useState<OpdVisit | null>(null);
  const visitIds = useMemo(() => visits.map((visit) => visit.visitId), [visits]);

  const refresh = useCallback(async () => {
    const result = await loadOpdBilling(visitIds);
    setBills(result.bills);
    setPayments(result.payments);
  }, [visitIds]);

  useEffect(() => {
    let active = true;
    loadOpdBilling(visitIds)
      .then((result) => {
        if (!active) return;
        setBills(result.bills);
        setPayments(result.payments);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load OPD billing.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [visitIds]);

  async function submitBill(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "bill") return;
    const form = new FormData(event.currentTarget);
    const serviceName = String(form.get("serviceName") || "").trim();
    const quantity = Number(form.get("quantity") || 1);
    const unitPrice = Number(form.get("unitPrice"));
    const discount = Number(form.get("discount") || 0);
    const tax = Number(form.get("tax") || 0);
    if (!serviceName || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unitPrice) || unitPrice < 0 ||
        !Number.isFinite(discount) || discount < 0 || !Number.isFinite(tax) || tax < 0 ||
        quantity * unitPrice <= 0 || discount > quantity * unitPrice) {
      setMessage("Enter a valid service, quantity, rate, discount and tax.");
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const result = await createOpdBill({
        patientId: dialog.visit.patientId,
        visitId: dialog.visit.visitId,
        items: [{ serviceName, description: String(form.get("description") || ""), quantity, unitPrice }],
        discount,
        tax,
        notes: String(form.get("notes") || ""),
      });
      setDialog(null);
      setMessage(`OPD bill ${String(result.bill_number)} created successfully.`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create OPD bill.");
    } finally {
      setSaving(false);
    }
  }

  async function submitPayment(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (dialog?.type !== "payment") return;
    const form = new FormData(event.currentTarget);
    const amount = Number(form.get("amount"));
    const alreadyPaid = payments.filter((payment) => payment.bill_id === dialog.bill.id)
      .reduce((sum, payment) => sum + payment.amount, 0);
    const outstanding = Math.max(0, dialog.bill.total_amount - alreadyPaid);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
      setMessage(`Enter an amount up to the outstanding balance of ${money(outstanding)}.`);
      return;
    }
    setSaving(true);
    setMessage("");
    try {
      const result = await recordOpdBillPayment({
        patientId: dialog.visit.patientId,
        billId: dialog.bill.id,
        amount,
        method: String(form.get("method") || "cash"),
        reference: String(form.get("reference") || ""),
        notes: String(form.get("notes") || ""),
      });
      setDialog(null);
      setMessage(`Payment received. Receipt: ${String(result.receipt_number)}`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to record OPD payment.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className={styles.opdBillingSection} aria-label="OPD billing">
      <div className={styles.panelHeading}>
        <div>
          <span className={styles.sectionLabel}>OPD BILLING</span>
          <h2>Outpatient bills and payments</h2>
        </div>
        <span className={styles.countBadge}>{bills.length} bills</span>
      </div>
      {message && <p className={styles.actionMessage} role="status">{message}</p>}
      {loading && <p className={styles.emptyState}>Loading OPD bills and payments…</p>}
      <div className={styles.admissionCards}>
        {visits.map((visit) => {
          const patientBills = bills.filter((bill) => bill.opd_visit_id === visit.visitId);
          const patientPayments = payments.filter((payment) => patientBills.some((bill) => bill.id === payment.bill_id));
          const billed = patientBills.reduce((sum, bill) => sum + bill.total_amount, 0);
          const paid = patientPayments.reduce((sum, payment) => sum + payment.amount, 0);
          const balance = billed - paid;
          return (
            <article className={styles.admissionCard} key={visit.visitId} aria-label={`OPD billing for ${visit.name}`}>
              <div className={styles.admissionCardHeader}>
                <div>
                  <span className={styles.admissionCardEyebrow}>OUTPATIENT</span>
                  <h3>{visit.name}</h3>
                  <p>{visit.age} years · {visit.gender} · {visit.phone || "No mobile"}</p>
                </div>
                <span className={styles.admissionId}>{visit.id}</span>
              </div>
              <div className={styles.admissionDetails}>
                <div><span>Patient No.</span><strong>{visit.patientNumber}</strong></div>
                <div><span>Visit date</span><strong>{dateTime(visit.visitAt)}</strong></div>
                <div><span>Bills</span><strong>{patientBills.length}</strong></div>
                <div><span>Outstanding</span><strong>{money(balance)}</strong></div>
              </div>
              <section className={styles.admissionCardBilling} aria-label="OPD bill summary">
                <div className={styles.admissionCardBillingTop}>
                  <strong>Billing summary</strong>
                  <span>{money(billed)} billed · {money(paid)} received</span>
                </div>
                {patientBills.map((bill) => {
                  const billPaid = payments.filter((payment) => payment.bill_id === bill.id)
                    .reduce((sum, payment) => sum + payment.amount, 0);
                  const due = Math.max(0, bill.total_amount - billPaid);
                  return (
                    <div className={styles.admissionBillItem} key={bill.id}>
                      <span><strong>{bill.bill_number}</strong> · {money(bill.total_amount)}</span>
                      <button className={styles.textButton} type="button" onClick={() => { setPrintingVisit(visit); setPrintingBill(bill); window.setTimeout(() => window.print(), 50); }}>Print A5 bill</button>
                      <small>{due > 0 ? `Due ${money(due)}` : "Paid"} · {bill.status.replace("_", " ")}</small>
                      {payments.filter((payment) => payment.bill_id === bill.id).map((payment) => (
                        <small className={styles.paymentHistoryRow} key={payment.id}>
                          Receipt {payment.receipt_number} · {money(payment.amount)} · {payment.payment_method === "cash" ? "Cash" : payment.payment_method.toUpperCase().replace("_", " ")} · {dateTime(payment.paid_at)}
                          {payment.transaction_reference ? ` · Ref: ${payment.transaction_reference}` : ""}
                        </small>
                      ))}
                      {due > 0 && <button className={styles.textButton} type="button" onClick={() => setDialog({ type: "payment", visit, bill })}>Receive payment</button>}
                    </div>
                  );
                })}
                {!patientBills.length && <p className={styles.emptyState}>No OPD bill created for this visit.</p>}
              </section>
              <div className={styles.admissionCardActions}>
                <button className={styles.admissionActionButton} type="button" onClick={() => setDialog({ type: "bill", visit })}>+ Create OPD bill</button>
              </div>
            </article>
          );
        })}
        {!visits.length && <p className={styles.emptyState}>Register an OPD visit to start billing.</p>}
      </div>
      {printingBill && printingVisit && (
        <section className={styles.printDocument} data-print-page="opd">
          <div className={styles.printDocumentHeading}><strong>ATHARVA CHEST HOSPITAL</strong><span>OUTPATIENT BILL</span></div>
          <div className={styles.printPatientDetails}>
            <span><b>Patient:</b> {printingVisit.name}</span><span><b>OPD No.:</b> {printingVisit.id}</span>
            <span><b>Patient No.:</b> {printingVisit.patientNumber}</span><span><b>Age / Gender:</b> {printingVisit.age} / {printingVisit.gender}</span>
            <span><b>Mobile:</b> {printingVisit.phone || "—"}</span><span><b>Bill No.:</b> {printingBill.bill_number}</span>
            <span><b>Visit Date:</b> {dateTime(printingVisit.visitAt)}</span><span><b>Bill Date:</b> {dateTime(printingBill.bill_date)}</span>
          </div>
          <table className={styles.printItemsTable}><thead><tr><th>#</th><th>Service / Description</th><th>Qty</th><th>Rate</th><th>Amount</th></tr></thead>
            <tbody>{printingBill.items.map((item,index)=><tr key={item.id}><td>{index+1}</td><td>{item.service_name}{item.description ? <small>{item.description}</small> : null}</td><td>{item.quantity}</td><td>{money(item.unit_price)}</td><td>{money(item.line_total)}</td></tr>)}</tbody>
          </table>
          <div className={styles.printTotals}><p>Subtotal: <b>{money(printingBill.subtotal)}</b></p><p>Discount: <b>{money(printingBill.discount)}</b></p><p>Tax: <b>{money(printingBill.tax)}</b></p><p className={styles.printGrandTotal}>Total: <b>{money(printingBill.total_amount)}</b></p></div>
          <h3 className={styles.printSubheading}>Payment details</h3>
          {payments.filter(payment=>payment.bill_id===printingBill.id).length ? <table className={styles.printItemsTable}><thead><tr><th>Receipt</th><th>Date</th><th>Mode</th><th>Reference</th><th>Amount</th></tr></thead><tbody>{payments.filter(payment=>payment.bill_id===printingBill.id).map(payment=><tr key={payment.id}><td>{payment.receipt_number}</td><td>{dateTime(payment.paid_at)}</td><td>{payment.payment_method.toUpperCase().replace("_"," ")}</td><td>{payment.transaction_reference || "—"}</td><td>{money(payment.amount)}</td></tr>)}</tbody></table> : <p>No payments recorded.</p>}
          <div className={styles.printSignature}><span>Patient Signature</span><span>Authorised Signatory</span></div>
        </section>
      )}
      {dialog && (
        <div className={styles.billingDialogBackdrop} role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setDialog(null); }}>
          <section className={styles.billingDialog} role="dialog" aria-modal="true" aria-labelledby="opd-billing-dialog-title">
            <div className={styles.panelHeading}>
              <div>
                <span className={styles.sectionLabel}>{dialog.type === "bill" ? "NEW OPD BILL" : "OPD BILL PAYMENT"}</span>
                <h2 id="opd-billing-dialog-title">{dialog.type === "bill" ? "Create outpatient bill" : `Receive payment · ${dialog.bill.bill_number}`}</h2>
              </div>
              <button className={styles.textButton} type="button" disabled={saving} onClick={() => setDialog(null)}>Close</button>
            </div>
            <p className={styles.registrationRule}>{dialog.visit.name} · {dialog.visit.id} · {dialog.visit.patientNumber}</p>
            {dialog.type === "bill" ? (
              <form className={styles.registrationForm} onSubmit={submitBill}>
                <label className={styles.field}>Service / charge<input name="serviceName" placeholder="Consultation, procedure, test…" required /></label>
                <label className={styles.field}>Description (optional)<input name="description" /></label>
                <div className={styles.formRow}>
                  <label className={styles.field}>Quantity<input name="quantity" type="number" min="0.01" step="0.01" defaultValue="1" required /></label>
                  <label className={styles.field}>Rate (₹)<input name="unitPrice" type="number" min="0.01" step="0.01" required /></label>
                </div>
                <div className={styles.formRow}>
                  <label className={styles.field}>Discount (₹)<input name="discount" type="number" min="0" step="0.01" defaultValue="0" /></label>
                  <label className={styles.field}>Tax (₹)<input name="tax" type="number" min="0" step="0.01" defaultValue="0" /></label>
                </div>
                <label className={styles.field}>Notes<textarea name="notes" rows={2} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving}>{saving ? "Saving…" : "Create OPD bill"}</button>
              </form>
            ) : (
              <form className={styles.registrationForm} onSubmit={submitPayment}>
                <p className={styles.registrationRule}>Bill total: {money(dialog.bill.total_amount)} · Outstanding: {money(Math.max(0, dialog.bill.total_amount - payments.filter((payment) => payment.bill_id === dialog.bill.id).reduce((sum, payment) => sum + payment.amount, 0)))}</p>
                <label className={styles.field}>Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" defaultValue={Math.max(0, dialog.bill.total_amount - payments.filter((payment) => payment.bill_id === dialog.bill.id).reduce((sum, payment) => sum + payment.amount, 0)).toFixed(2)} required /></label>
                <label className={styles.field}>Payment method<select name="method" defaultValue="cash"><option value="cash">Cash</option><option value="upi">Online · UPI</option><option value="card">Online · Card</option><option value="bank_transfer">Online · Bank transfer</option><option value="cheque">Cheque</option><option value="other">Other</option></select></label>
                <label className={styles.field}>Transaction reference (optional)<input name="reference" /></label>
                <label className={styles.field}>Notes (optional)<textarea name="notes" rows={2} /></label>
                <button className={styles.registerButton} type="submit" disabled={saving}>{saving ? "Saving…" : "Save payment and receipt"}</button>
              </form>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
