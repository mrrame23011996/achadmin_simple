"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { createClient } from "@/lib/supabase/browser";
import styles from "./accounts.module.css";

type BillRow = { id: string; bill_number: string | null; patient_id: string; department: string | null; bill_date: string; total_amount: number | string; status: string | null };
type PaymentRow = { id: string; receipt_number: string | null; patient_id: string; bill_id: string | null; amount: number | string; payment_method: string | null; payment_type: string | null; paid_at: string; notes: string | null };
type ExpenseRow = { id: string; expense_date: string; category: string; description: string; amount: number | string; payment_method: string; vendor: string | null };
type PatientRow = { id: string; full_name: string; phone: string | null };
type Section = "Bills" | "Collections" | "Expenses" | "Reports";

const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

export default function Accounts() {
  const [section, setSection] = useState<Section>("Bills");
  const [bills, setBills] = useState<BillRow[]>([]);
  const [payments, setPayments] = useState<PaymentRow[]>([]);
  const [expenses, setExpenses] = useState<ExpenseRow[]>([]);
  const [patients, setPatients] = useState<Record<string, PatientRow>>({});
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [showExpenseForm, setShowExpenseForm] = useState(false);

  const load = useCallback(async () => {
    if (!from || !to) return;
    setLoading(true); setError("");
    try {
      const db = createClient();
      const [billResult, paymentResult, expenseResult] = await Promise.all([
        db.from("bills").select("id,bill_number,patient_id,department,bill_date,total_amount,status").gte("bill_date", from).lte("bill_date", to).order("bill_date", { ascending: false }),
        db.from("payments").select("id,receipt_number,patient_id,bill_id,amount,payment_method,payment_type,paid_at,notes").gte("paid_at", from + "T00:00:00").lte("paid_at", to + "T23:59:59").order("paid_at", { ascending: false }),
        db.from("account_expenses").select("id,expense_date,category,description,amount,payment_method,vendor").gte("expense_date", from).lte("expense_date", to).order("expense_date", { ascending: false }),
      ]);
      if (billResult.error) throw billResult.error;
      if (paymentResult.error) throw paymentResult.error;
      if (expenseResult.error) throw expenseResult.error;
      const billRows = (billResult.data ?? []) as BillRow[];
      const paymentRows = (paymentResult.data ?? []) as PaymentRow[];
      const expenseRows = (expenseResult.data ?? []) as ExpenseRow[];
      const patientIds = [...new Set([...billRows.map((row) => row.patient_id), ...paymentRows.map((row) => row.patient_id)])];
      let patientMap: Record<string, PatientRow> = {};
      if (patientIds.length) {
        const patientResult = await db.from("patients").select("id,full_name,phone").in("id", patientIds);
        if (patientResult.error) throw patientResult.error;
        patientMap = Object.fromEntries(((patientResult.data ?? []) as PatientRow[]).map((patient) => [patient.id, patient]));
      }
      setBills(billRows); setPayments(paymentRows); setExpenses(expenseRows); setPatients(patientMap);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Unable to load accounts records.");
    } finally { setLoading(false); }
  }, [from, to]);

  useEffect(() => {
    void Promise.resolve().then(() => {
      const now = new Date();
      const date = now.toISOString().slice(0, 10);
      setTodayDate(date);
      setTo(date);
      setFrom(date.slice(0, 8) + "01");
    });
  }, []);
  useEffect(() => { void Promise.resolve().then(() => load()); }, [load]);

  const filteredBills = useMemo(() => bills.filter((bill) => {
    const patient = patients[bill.patient_id];
    const term = search.trim().toLowerCase();
    return !term || [bill.bill_number, patient?.full_name, patient?.phone, bill.department].some((value) => String(value ?? "").toLowerCase().includes(term));
  }), [bills, patients, search]);
  const filteredPayments = useMemo(() => payments.filter((payment) => {
    const patient = patients[payment.patient_id];
    const term = search.trim().toLowerCase();
    return !term || [payment.receipt_number, patient?.full_name, patient?.phone, payment.payment_method].some((value) => String(value ?? "").toLowerCase().includes(term));
  }), [payments, patients, search]);

  const billedTotal = bills.reduce((sum, row) => sum + Number(row.total_amount || 0), 0);
  const collectedTotal = payments.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const expenseTotal = expenses.reduce((sum, row) => sum + Number(row.amount || 0), 0);
  const outstanding = Math.max(0, billedTotal - payments.filter((payment) => payment.bill_id).reduce((sum, row) => sum + Number(row.amount || 0), 0));

  async function saveExpense(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setNotice(""); setError("");
    const form = new FormData(event.currentTarget);
    const payload = {
      expense_date: String(form.get("expense_date")),
      category: String(form.get("category")),
      description: String(form.get("description")).trim(),
      amount: Number(form.get("amount")),
      payment_method: String(form.get("payment_method")),
      vendor: String(form.get("vendor") || "").trim() || null,
    };
    if (!payload.description || !Number.isFinite(payload.amount) || payload.amount <= 0) { setError("Enter an expense description and a valid amount."); return; }
    const { error: saveError } = await createClient().from("account_expenses").insert(payload);
    if (saveError) { setError(saveError.message); return; }
    setShowExpenseForm(false); setNotice("Expense saved."); await load();
  }

  return <section className={styles.accounts}>
    <div className={styles.heading}>
      <div><span className={styles.eyebrow}>HOSPITAL FINANCE</span><h1>Accounts</h1><p>View bills, payments, expenses and simple reports.</p></div>
      <div className={styles.headingActions}><button type="button" className={styles.refresh} onClick={() => void load()}>↻ Refresh</button><button type="button" className={styles.printButton} onClick={() => window.print()}>Print {section === "Reports" ? "report" : section.toLowerCase()}</button></div>
    </div>
    <p className={styles.printRange}>Period: {from} to {to}</p>\n    <div className={styles.tabs} role="tablist" aria-label="Accounts sections">
      {(["Bills", "Collections", "Expenses", "Reports"] as Section[]).map((item) => <button type="button" role="tab" aria-selected={section === item} className={section === item ? styles.selected : ""} key={item} onClick={() => { setSection(item); setSearch(""); }}>{item}</button>)}
    </div>
    <div className={styles.filters}>
      <label>From <input type="date" value={from} max={to} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>To <input type="date" value={to} min={from} max={todayDate} onChange={(event) => setTo(event.target.value)} /></label>
      {(section === "Bills" || section === "Collections") && <label className={styles.search}>Search <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Patient, bill or receipt no." /></label>}
      {section === "Expenses" && <button type="button" className={styles.primary} onClick={() => setShowExpenseForm((value) => !value)}>{showExpenseForm ? "Close" : "+ Add expense"}</button>}
    </div>
    {error && <p className={styles.error} role="alert">{error}</p>}
    {notice && <p className={styles.notice} role="status">{notice}</p>}
    {loading ? <p className={styles.empty}>Loading accounts records…</p> : <>
      {section === "Bills" && <div className={styles.tableWrap}><table><thead><tr><th>Bill no.</th><th>Date</th><th>Patient</th><th>Department</th><th>Bill amount</th><th>Status</th></tr></thead><tbody>
        {filteredBills.map((bill) => <tr key={bill.id}><td>{bill.bill_number || "—"}</td><td>{bill.bill_date?.slice(0, 10)}</td><td>{patients[bill.patient_id]?.full_name || "Patient"}</td><td>{bill.department || "—"}</td><td>{money(Number(bill.total_amount))}</td><td>{bill.status || "—"}</td></tr>)}
        {!filteredBills.length && <tr><td colSpan={6} className={styles.empty}>No bills found for this period.</td></tr>}
      </tbody></table></div>}
      {section === "Collections" && <div className={styles.tableWrap}><table><thead><tr><th>Receipt no.</th><th>Date</th><th>Patient</th><th>Type</th><th>Method</th><th>Amount</th></tr></thead><tbody>
        {filteredPayments.map((payment) => <tr key={payment.id}><td>{payment.receipt_number || "—"}</td><td>{new Date(payment.paid_at).toLocaleString("en-IN")}</td><td>{patients[payment.patient_id]?.full_name || "Patient"}</td><td>{payment.payment_type || "—"}</td><td>{payment.payment_method || "—"}</td><td>{money(Number(payment.amount))}</td></tr>)}
        {!filteredPayments.length && <tr><td colSpan={6} className={styles.empty}>No collections found for this period.</td></tr>}
      </tbody></table></div>}
      {section === "Expenses" && <>
        {showExpenseForm && <form className={styles.expenseForm} onSubmit={saveExpense}>
          <label>Date<input name="expense_date" type="date" defaultValue={todayDate} required /></label>
          <label>Category<select name="category" defaultValue="General"><option>General</option><option>Salary</option><option>Medical supplies</option><option>Utilities</option><option>Maintenance</option><option>Rent</option><option>Other</option></select></label>
          <label className={styles.wide}>Description<input name="description" required placeholder="What was the expense for?" /></label>
          <label>Amount (₹)<input name="amount" type="number" min="0.01" step="0.01" required /></label>
          <label>Payment method<select name="payment_method"><option>Cash</option><option>UPI</option><option>Card</option><option>Bank transfer</option><option>Cheque</option></select></label>
          <label className={styles.wide}>Vendor (optional)<input name="vendor" /></label>
          <div className={styles.formActions}><button type="button" onClick={() => setShowExpenseForm(false)}>Cancel</button><button type="submit" className={styles.primary}>Save expense</button></div>
        </form>}
        <div className={styles.tableWrap}><table><thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Vendor</th><th>Method</th><th>Amount</th></tr></thead><tbody>
          {expenses.map((expense) => <tr key={expense.id}><td>{expense.expense_date}</td><td>{expense.category}</td><td>{expense.description}</td><td>{expense.vendor || "—"}</td><td>{expense.payment_method}</td><td>{money(Number(expense.amount))}</td></tr>)}
          {!expenses.length && <tr><td colSpan={6} className={styles.empty}>No expenses recorded for this period.</td></tr>}
        </tbody></table></div>
      </>}
      {section === "Reports" && <div className={styles.reportGrid}>
        <article><span>Total bills</span><strong>{money(billedTotal)}</strong><small>{bills.length} bills</small></article>
        <article><span>Collections received</span><strong>{money(collectedTotal)}</strong><small>{payments.length} receipts/payments</small></article>
        <article><span>Outstanding on billed payments*</span><strong>{money(outstanding)}</strong><small>Calculated from bill-linked payments</small></article>
        <article><span>Expenses</span><strong>{money(expenseTotal)}</strong><small>{expenses.length} expense entries</small></article>
        <article><span>Net collection after expenses</span><strong>{money(collectedTotal - expenseTotal)}</strong><small>Collections minus recorded expenses</small></article>
        <p className={styles.disclaimer}>*Advance payments not linked to a bill are not deducted from outstanding. Figures use the selected date range.</p>
      </div>}
    </>}
  </section>;
}
