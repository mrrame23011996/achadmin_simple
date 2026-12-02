"use client";

import { useEffect, useState, type CSSProperties } from "react";
import {
  createAdmissionBill,
  loadAdmissionBilling,
  recordAdmissionPayment,
  updateAdmissionPatient,
  type BillingBill,
  type BillingPayment,
} from "@/lib/hospital/billing";

type AdmissionRow = {
  id: string;
  admissionId: string;
  patientId: string;
  patientNumber?: string;
  opdId?: string;
  name: string;
  age: number;
  gender: string;
  phone: string;
  address: string;
  ward?: string;
  bedNo?: string;
  admittedAt: string;
};

type Props = {
  admissions: AdmissionRow[];
  totalCount: number;
  search: string;
  onSearchChange: (value: string) => void;
  onDischarge: (admission: AdmissionRow) => void;
  onPatientUpdated: () => Promise<void>;
};

const currency = new Intl.NumberFormat("en-IN", {
  style: "currency",
  currency: "INR",
  maximumFractionDigits: 2,
});

function paymentMethodPrompt(): "cash" | "card" | "upi" | "bank_transfer" | "cheque" | "other" | null {
  const value = window.prompt(
    "Payment method: cash, card, upi, bank_transfer, cheque, other",
    "cash",
  );
  if (value === null) return null;
  const method = value.trim().toLowerCase();
  if (["cash", "card", "upi", "bank_transfer", "cheque", "other"].includes(method)) {
    return method as "cash" | "card" | "upi" | "bank_transfer" | "cheque" | "other";
  }
  window.alert("Enter cash, card, upi, bank_transfer, cheque, or other.");
  return null;
}

export default function AdmissionBillingTable({
  admissions,
  totalCount,
  search,
  onSearchChange,
  onDischarge,
  onPatientUpdated,
}: Props) {
  const [bills, setBills] = useState<BillingBill[]>([]);
  const [payments, setPayments] = useState<BillingPayment[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [message, setMessage] = useState("");

  async function refreshBilling() {
    const records = await loadAdmissionBilling(admissions.map((item) => item.admissionId));
    setBills(records.bills);
    setPayments(records.payments);
  }

  useEffect(() => {
    let active = true;
    setLoading(true);
    loadAdmissionBilling(admissions.map((item) => item.admissionId))
      .then((records) => {
        if (!active) return;
        setBills(records.bills);
        setPayments(records.payments);
      })
      .catch((error: unknown) => {
        if (active) setMessage(error instanceof Error ? error.message : "Unable to load billing records.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, [admissions]);

  async function addBill(admission: AdmissionRow) {
    const serviceName = window.prompt("Bill item / service name:");
    if (!serviceName?.trim()) return;
    const quantityText = window.prompt("Quantity:", "1");
    if (quantityText === null) return;
    const quantity = Number(quantityText);
    const amountText = window.prompt("Rate per unit (₹):", "0");
    if (amountText === null) return;
    const amount = Number(amountText);
    const discountText = window.prompt("Discount amount (₹):", "0");
    if (discountText === null) return;
    const discount = Number(discountText);
    const taxText = window.prompt("Tax amount (₹):", "0");
    if (taxText === null) return;
    const tax = Number(taxText);
    const subtotal = quantity * amount;
    if (!Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(amount) || amount < 0 ||
        !Number.isFinite(discount) || discount < 0 || discount > subtotal ||
        !Number.isFinite(tax) || tax < 0 || subtotal - discount + tax <= 0) {
      setMessage("Check quantity, rate, discount and tax. The final bill total must be greater than zero.");
      return;
    }
    setBusyId(admission.admissionId);
    setMessage("Creating bill…");
    try {
      const result = await createAdmissionBill({
        patientId: admission.patientId,
        admissionId: admission.admissionId,
        serviceName: serviceName.trim(),
        quantity,
        unitPrice: amount,
        discount,
        tax,
      });
      await refreshBilling();
      setMessage(`Bill ${String(result.bill_number)} created successfully.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to create bill.");
    } finally {
      setBusyId(null);
    }
  }

  async function collectAdvance(admission: AdmissionRow) {
    const amountText = window.prompt("Advance amount collected (₹):");
    if (amountText === null) return;
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0) {
      setMessage("Enter an advance amount greater than zero.");
      return;
    }
    const method = paymentMethodPrompt();
    if (!method) return;
    setBusyId(admission.admissionId);
    setMessage("Recording advance payment…");
    try {
      const result = await recordAdmissionPayment({
        type: "advance",
        patientId: admission.patientId,
        admissionId: admission.admissionId,
        amount,
        method,
      });
      await refreshBilling();
      setMessage(`Advance receipt ${String(result.receipt_number)} recorded.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to record advance.");
    } finally {
      setBusyId(null);
    }
  }

  async function payBill(admission: AdmissionRow, bill: BillingBill) {
    const paid = payments
      .filter((payment) => payment.bill_id === bill.id && payment.payment_type === "bill")
      .reduce((sum, payment) => sum + payment.amount, 0);
    const outstanding = Math.max(0, bill.total_amount - paid);
    if (outstanding <= 0) return;
    const amountText = window.prompt(`Outstanding: ${currency.format(outstanding)}. Amount received (₹):`, outstanding.toFixed(2));
    if (amountText === null) return;
    const amount = Number(amountText);
    if (!Number.isFinite(amount) || amount <= 0 || amount > outstanding) {
      setMessage("Enter a payment greater than zero and no more than the outstanding balance.");
      return;
    }
    const method = paymentMethodPrompt();
    if (!method) return;
    setBusyId(admission.admissionId);
    setMessage("Recording bill payment…");
    try {
      const result = await recordAdmissionPayment({
        type: "bill",
        patientId: admission.patientId,
        admissionId: admission.admissionId,
        billId: bill.id,
        amount,
        method,
      });
      await refreshBilling();
      setMessage(`Receipt ${String(result.receipt_number)} recorded.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to record bill payment.");
    } finally {
      setBusyId(null);
    }
  }

  async function editPatient(admission: AdmissionRow) {
    const name = window.prompt("Patient full name:", admission.name);
    if (name === null || !name.trim()) return;
    const ageText = window.prompt("Age:", String(admission.age));
    if (ageText === null) return;
    const age = Number(ageText);
    if (!Number.isInteger(age) || age < 0 || age > 125) {
      setMessage("Enter a valid age between 0 and 125.");
      return;
    }
    const gender = window.prompt("Gender:", admission.gender);
    if (gender === null || !gender.trim()) return;
    const phone = window.prompt("Mobile number:", admission.phone);
    if (phone === null) return;
    const address = window.prompt("Address:", admission.address);
    if (address === null || !address.trim()) return;
    setBusyId(admission.admissionId);
    setMessage("Updating patient details…");
    try {
      await updateAdmissionPatient({
        patientId: admission.patientId,
        name: name.trim(),
        age,
        gender: gender.trim(),
        phone: phone.trim(),
        address: address.trim(),
      });
      await onPatientUpdated();
      setMessage("Patient details updated successfully.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Unable to update patient details.");
    } finally {
      setBusyId(null);
    }
  }

  const th: CSSProperties = {
    padding: "11px 12px",
    textAlign: "left",
    whiteSpace: "nowrap",
    color: "var(--blue-grey)",
    fontSize: 10,
    letterSpacing: "0.04em",
    textTransform: "uppercase",
    borderBottom: "1px solid var(--muted-blue)",
  };
  const td: CSSProperties = {
    padding: "12px",
    verticalAlign: "top",
    borderBottom: "1px solid var(--muted-blue)",
    color: "var(--off-white)",
    fontSize: 12,
  };
  const action: CSSProperties = {
    border: "1px solid var(--muted-blue)",
    borderRadius: 7,
    background: "transparent",
    color: "var(--off-white)",
    minWidth: 34,
    minHeight: 32,
    cursor: "pointer",
    margin: "0 4px 4px 0",
  };

  return (
    <section className="panel" aria-labelledby="current-admissions-title" style={{
      padding: 18, border: "1px solid var(--muted-blue)", borderRadius: 12,
      background: "var(--panel, transparent)", minWidth: 0,
    }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <div>
          <span style={{ color: "var(--teal)", fontSize: 10, letterSpacing: "0.1em" }}>INPATIENT</span>
          <h2 id="current-admissions-title" style={{ margin: "5px 0 12px", color: "var(--off-white)", fontSize: 18 }}>Current admissions</h2>
        </div>
        <span>{totalCount} patients</span>
      </div>
      <label style={{ display: "block", marginBottom: 12 }}>
        <span className="sr-only">Search current admissions</span>
        <input
          aria-label="Search current admissions"
          value={search}
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder="Search by name, IP No., mobile, ward or bed"
          style={{ width: "100%", minHeight: 40, padding: "8px 12px", borderRadius: 8, border: "1px solid var(--muted-blue)", background: "var(--deep-navy)", color: "var(--off-white)" }}
        />
      </label>
      {message && <p role="status" style={{ color: "var(--teal)", fontSize: 12 }}>{message}</p>}
      {loading && <p style={{ color: "var(--blue-grey)", fontSize: 12 }}>Loading bills and payments…</p>}
      <div style={{ overflowX: "auto", width: "100%" }}>
        <table style={{ width: "100%", minWidth: 850, borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={th}>Reg No./IP No.</th>
              <th style={th}>Patient info</th>
              <th style={th}>Ward/Bed</th>
              <th style={th}>DOA</th>
              <th style={th}>Mobile no.</th>
              <th style={th}>Bills</th>
              <th style={th}>Actions</th>
            </tr>
          </thead>
          <tbody>
            {admissions.map((admission) => {
              const patientBills = bills.filter((bill) => bill.admission_id === admission.admissionId);
              const advanceTotal = payments
                .filter((payment) => payment.admission_id === admission.admissionId && payment.payment_type === "advance")
                .reduce((sum, payment) => sum + payment.amount, 0);
              return (
                <tr key={admission.admissionId}>
                  <td style={td}>
                    <strong>{admission.patientNumber ?? "—"} / {admission.id}</strong>
                    <div style={{ color: "var(--blue-grey)", fontSize: 10 }}>{admission.opdId ?? "Direct IPD"}</div>
                  </td>
                  <td style={td}>
                    <strong>{admission.name}</strong>
                    <div style={{ color: "var(--blue-grey)", fontSize: 10 }}>{admission.age} years · {admission.gender}</div>
                  </td>
                  <td style={td}>{admission.ward ?? "—"}{admission.bedNo ? ` / ${admission.bedNo}` : ""}</td>
                  <td style={td}>{new Date(admission.admittedAt).toLocaleDateString("en-IN")}</td>
                  <td style={td}>{admission.phone || "—"}</td>
                  <td style={td}>
                    <strong>{patientBills.length} bill(s)</strong>
                    {patientBills.map((bill) => {
                      const paid = payments
                        .filter((payment) => payment.bill_id === bill.id && payment.payment_type === "bill")
                        .reduce((sum, payment) => sum + payment.amount, 0);
                      const due = Math.max(0, bill.total_amount - paid);
                      return (
                        <div key={bill.id} style={{ marginTop: 6, fontSize: 10 }}>
                          <div>{bill.bill_number} · {currency.format(bill.total_amount)}</div>
                          <div style={{ color: due > 0 ? "#e5b45d" : "var(--teal)" }}>
                            {due > 0 ? `Due ${currency.format(due)}` : "Paid"}
                          </div>
                          {due > 0 && (
                            <button type="button" style={action} disabled={busyId === admission.admissionId} onClick={() => void payBill(admission, bill)}>
                              Collect payment
                            </button>
                          )}
                        </div>
                      );
                    })}
                    <div style={{ color: "var(--blue-grey)", fontSize: 10, marginTop: 5 }}>
                      Advance collected: {currency.format(advanceTotal)}
                    </div>
                    {payments
                      .filter((payment) => payment.admission_id === admission.admissionId)
                      .slice(0, 3)
                      .map((payment) => (
                        <div key={payment.id} style={{ marginTop: 4, color: "var(--blue-grey)", fontSize: 10 }}>
                          {payment.receipt_number} · {payment.payment_type} · {currency.format(payment.amount)}
                        </div>
                      ))}
                  </td>
                  <td style={{ ...td, minWidth: 150 }}>
                    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center" }}>
                      <button type="button" style={action} title="Edit patient information" aria-label={`Edit patient ${admission.name}`} disabled={busyId === admission.admissionId} onClick={() => void editPatient(admission)}>✎</button>
                      <button type="button" style={action} title="Create bill" aria-label={`Create bill for ${admission.name}`} disabled={busyId === admission.admissionId} onClick={() => void addBill(admission)}>＋</button>
                      <button type="button" style={action} title="Collect advance" aria-label={`Collect advance for ${admission.name}`} disabled={busyId === admission.admissionId} onClick={() => void collectAdvance(admission)}>₹</button>
                      <button type="button" style={action} title="Discharge patient" aria-label={`Discharge ${admission.name}`} disabled={busyId === admission.admissionId} onClick={() => onDischarge(admission)}>⇥</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {!admissions.length && (
              <tr><td style={td} colSpan={7}>No current admissions.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
