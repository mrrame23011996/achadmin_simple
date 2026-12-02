import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import OverviewDashboard, { getTimeGreeting } from "./overview-dashboard";

const { replace, refresh, signOut } = vi.hoisted(() => ({
  replace: vi.fn(),
  refresh: vi.fn(),
  signOut: vi.fn(),
}));

type MockReceptionRecord = {
  id: string;
  patientId: string;
  admissionId?: string;
  visitId?: string;
  name: string;
  age: number;
  gender: string;
  address: string;
  phone: string;
  patientNumber?: string;
  visitAt?: string;
  opdId?: string;
  source?: string;
  admittedAt?: string;
  dischargedAt?: string;
  attenderName?: string;
  attenderRelation?: string;
  attenderMobile?: string;
  attenderAddress?: string;
};

const receptionMocks = vi.hoisted(() => {
  const state = {
    opdPatients: [] as MockReceptionRecord[],
    admissions: [] as MockReceptionRecord[],
    discharges: [] as MockReceptionRecord[],
  };
  const reset = () => {
    state.opdPatients = [];
    state.admissions = [];
    state.discharges = [];
  };
  const loadReceptionRecords = vi.fn(async () => ({
    opdPatients: [...state.opdPatients],
    admissions: [...state.admissions],
    discharges: [...state.discharges],
  }));
  const registerOpdPatient = vi.fn(async (input: Record<string, unknown>) => {
    const record: MockReceptionRecord = {
      id: "OPD-1044",
      patientId: "patient-1",
      visitId: "visit-1",
      name: String(input.name ?? ""),
      age: Number(input.age ?? 0),
      gender: String(input.gender ?? ""),
      address: String(input.address ?? ""),
      phone: String(input.phone ?? ""),
      patientNumber: "MR-2026-000001",
      visitAt: "2026-12-02T10:00:00+05:30",
    };
    state.opdPatients.unshift(record);
    return { full_name: record.name, patient_number: record.patientNumber, opd_number: record.id };
  });
  const registerDirectIpdPatient = vi.fn(async (input: Record<string, unknown>) => {
    const record: MockReceptionRecord = {
      id: "IPD-2036",
      admissionId: "admission-1",
      patientId: "patient-2",
      name: String(input.name ?? ""),
      age: Number(input.age ?? 0),
      gender: String(input.gender ?? ""),
      address: String(input.address ?? ""),
      phone: String(input.phone ?? ""),
      patientNumber: "MR-2026-000002",
      source: input.emergency ? "Emergency" : "Direct",
      admittedAt: "2026-12-02T10:30:00+05:30",
      attenderName: String(input.attenderName ?? ""),
      attenderRelation: String(input.attenderRelation ?? ""),
      attenderMobile: String(input.attenderMobile ?? ""),
      attenderAddress: String(input.attenderAddress ?? ""),
    };
    state.admissions.unshift(record);
    return { full_name: record.name, patient_number: record.patientNumber, ip_number: record.id };
  });
  const admitExistingOpdPatient = vi.fn(async (input: Record<string, unknown>) => {
    const patient = state.opdPatients.find((item) => item.patientId === String(input.patientId));
    const record: MockReceptionRecord = {
      id: "IPD-2036",
      admissionId: "admission-1",
      patientId: String(input.patientId ?? ""),
      name: patient?.name ?? "",
      age: patient?.age ?? 0,
      gender: patient?.gender ?? "",
      address: patient?.address ?? "",
      phone: patient?.phone ?? "",
      patientNumber: patient?.patientNumber,
      opdId: patient?.id,
      source: "OPD",
      admittedAt: "2026-12-02T10:30:00+05:30",
      attenderName: String(input.attenderName ?? ""),
      attenderRelation: String(input.attenderRelation ?? ""),
      attenderMobile: String(input.attenderMobile ?? ""),
      attenderAddress: String(input.attenderAddress ?? ""),
    };
    state.admissions.unshift(record);
    return { ip_number: record.id };
  });
  const dischargeAdmission = vi.fn(async (admissionId: string) => {
    const index = state.admissions.findIndex((item) => item.admissionId === admissionId);
    if (index >= 0) {
      const [record] = state.admissions.splice(index, 1);
      state.discharges.unshift({ ...record, dischargedAt: "2026-12-02T12:00:00+05:30" });
    }
    return { status: "discharged" };
  });
  return { state, reset, loadReceptionRecords, registerOpdPatient, registerDirectIpdPatient, admitExistingOpdPatient, dischargeAdmission };
});

const operationsMocks = vi.hoisted(() => ({
  loadEmployeeWorkspace: vi.fn(async () => ({ employees: [], shifts: [], attendance: [], leaveRequests: [], staffAccessAccounts: [] })),
  saveEmployeeRecord: vi.fn(async () => undefined),
  saveShift: vi.fn(async () => undefined),
  saveAttendance: vi.fn(async () => undefined),
  saveLeaveDecision: vi.fn(async () => undefined),
  setEmployeeActive: vi.fn(async () => undefined),
  createPayrollDraft: vi.fn(async () => "payroll-run-id"),
  loadFacilityWorkspace: vi.fn(async () => ({ equipment: [], supplies: [], supplyRequests: [] })),
  createEquipment: vi.fn(async () => undefined),
  changeEquipmentStatus: vi.fn(async () => undefined),
  createSupply: vi.fn(async () => undefined),
  restockInventory: vi.fn(async () => undefined),
  decideSupplyRequest: vi.fn(async () => undefined),
  loadEscalationWorkspace: vi.fn(async () => ({ escalations: [], staffDirectory: [] })),
  createEscalation: vi.fn(async () => undefined),
  assignEscalation: vi.fn(async () => undefined),
  toggleEscalationCompletion: vi.fn(async () => undefined),
}));

vi.mock("@/lib/hospital/operations", () => operationsMocks);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({ auth: { signOut } }),
}));


const billingMocks = vi.hoisted(() => ({
  loadAdmissionBilling: vi.fn(async () => ({ bills: [], payments: [] })),
  createAdmissionBill: vi.fn(async () => ({ bill_number: "BILL-2026-000001" })),
  recordAdmissionPayment: vi.fn(async () => ({ receipt_number: "RCPT-2026-000001" })),
  updateAdmissionPatient: vi.fn(async () => undefined),
}));

vi.mock("@/lib/hospital/billing", () => billingMocks);

vi.mock("@/lib/hospital/reception", () => ({
  loadReceptionRecords: receptionMocks.loadReceptionRecords,
  registerOpdPatient: receptionMocks.registerOpdPatient,
  registerDirectIpdPatient: receptionMocks.registerDirectIpdPatient,
  admitExistingOpdPatient: receptionMocks.admitExistingOpdPatient,
  dischargeAdmission: receptionMocks.dischargeAdmission,
}));

afterEach(() => {
  cleanup();
  replace.mockReset();
  refresh.mockReset();
  signOut.mockReset();
  receptionMocks.reset();
  receptionMocks.loadReceptionRecords.mockClear();
  receptionMocks.registerOpdPatient.mockClear();
  receptionMocks.registerDirectIpdPatient.mockClear();
  receptionMocks.admitExistingOpdPatient.mockClear();
  receptionMocks.dischargeAdmission.mockClear();
  billingMocks.loadAdmissionBilling.mockClear();
  billingMocks.createAdmissionBill.mockClear();
  billingMocks.recordAdmissionPayment.mockClear();
  billingMocks.updateAdmissionPatient.mockClear();
  Object.values(operationsMocks).forEach((mock) => mock.mockClear());
  vi.restoreAllMocks();
});

function fillPatientForm(name: string) {
  fireEvent.change(screen.getByRole("textbox", { name: "Patient name" }), {
    target: { value: name },
  });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Age" }), {
    target: { value: "35" },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Gender" }), {
    target: { value: "Female" },
  });
  fireEvent.change(screen.getByRole("textbox", { name: "Address" }), {
    target: { value: "35 Sample Road" },
  });
}

function fillIpdPatientForm(name: string) {
  fireEvent.change(screen.getByLabelText("Prefix"), {
    target: { value: "Mr" },
  });
  fireEvent.change(screen.getByLabelText("Full Name"), {
    target: { value: name },
  });
  fireEvent.change(screen.getByRole("combobox", { name: "Gender" }), {
    target: { value: "Female" },
  });
  fireEvent.change(screen.getByRole("spinbutton", { name: "Age" }), {
    target: { value: "35" },
  });
  fireEvent.change(screen.getByLabelText("Admission Date"), {
    target: { value: "2026-11-28" },
  });
  fireEvent.change(screen.getByLabelText("Admission Time"), {
    target: { value: "10:30" },
  });
  fireEvent.change(screen.getByLabelText("Ref. Doctor"), {
    target: { value: "Dr. Example" },
  });
  fireEvent.change(screen.getByLabelText("Ward"), {
    target: { value: "Medical" },
  });
  fireEvent.change(screen.getByLabelText("Bed No"), {
    target: { value: "12" },
  });
  fireEvent.change(screen.getByLabelText("Attender Name"), {
    target: { value: "Attender Example" },
  });
  fireEvent.change(screen.getByLabelText("Relation"), {
    target: { value: "Spouse" },
  });
  fireEvent.change(screen.getByLabelText("Mobile No"), {
    target: { value: "555-0199" },
  });
  fireEvent.change(screen.getByLabelText("Address", { selector: "textarea" }), {
    target: { value: "12 Sample Road" },
  });
}

describe("hospital overview without seeded demo data", () => {
  it("chooses a greeting based on the hour of day", () => {
    expect(getTimeGreeting(9)).toBe("Good morning");
    expect(getTimeGreeting(14)).toBe("Good afternoon");
    expect(getTimeGreeting(19)).toBe("Good evening");
  });

  it("shows an honest empty dashboard instead of fabricated metrics", () => {
    render(<OverviewDashboard />);
    expect(screen.getByText("No live overview metrics yet")).toBeDefined();
    expect(screen.queryByText("Urgent 1 · High 1 · Medium 1")).toBeNull();
    expect(screen.queryByText("These numbers are sample data")).toBeNull();
  });

  it("supports night and normal color modes", () => {
    render(<OverviewDashboard />);
    const app = screen.getByRole("main");
    expect(app.parentElement?.getAttribute("data-theme")).toBe("night");
    fireEvent.click(screen.getByRole("button", { name: "Normal mode" }));
    expect(app.parentElement?.getAttribute("data-theme")).toBe("normal");
  });

  it("signs out through Supabase and returns to the access page", async () => {
    signOut.mockResolvedValue({ error: null });
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(replace).toHaveBeenCalledWith("/"));
    expect(refresh).toHaveBeenCalled();
    expect(signOut).toHaveBeenCalled();
  });

  it("shows empty employee, escalation and facility modules without demo records", () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Employees" }));
    expect(screen.getByText("No employees match this search.")).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "Shifts" }));
    expect(screen.getByText("No custom shifts have been created.")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Escalations" }));
    expect(screen.getByText("No escalation reports match these filters.")).toBeDefined();
    expect(screen.queryByText("Oxygen outlet pressure fluctuating")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Facilities" }));
    expect(screen.getByText("No equipment matches this search.")).toBeDefined();
    fireEvent.click(screen.getByRole("tab", { name: "Supply Requests" }));
    expect(screen.getByText("No supply requests to review.")).toBeDefined();
  });

  it("saves employee and shift changes through Supabase operations", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Employees" }));
    fireEvent.click(screen.getByRole("button", { name: "Add employee" }));
    fireEvent.change(screen.getByLabelText("Full name"), { target: { value: "Test Staff" } });
    fireEvent.change(screen.getByLabelText("Role"), { target: { value: "Nurse" } });
    fireEvent.change(screen.getByLabelText("Department"), { target: { value: "Nursing" } });
    fireEvent.change(screen.getByLabelText("Monthly salary (local currency)"), { target: { value: "25000" } });
    fireEvent.click(screen.getByRole("button", { name: "Add employee", exact: true }));
    await waitFor(() => expect(operationsMocks.saveEmployeeRecord).toHaveBeenCalledWith(expect.objectContaining({ name: "Test Staff", role: "Nurse", department: "Nursing", monthlySalary: 25000 })));

    fireEvent.click(screen.getByRole("tab", { name: "Shifts" }));
    fireEvent.change(screen.getByLabelText("Shift name"), { target: { value: "Night" } });
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "20:00" } });
    fireEvent.change(screen.getByLabelText("End time"), { target: { value: "08:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Create custom shift" }));
    await waitFor(() => expect(operationsMocks.saveShift).toHaveBeenCalledWith({ name: "Night", startTime: "20:00", endTime: "08:00" }));
  });

  it("registers an OPD patient and retrieves it from the reception records", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fillPatientForm("Test OPD Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register OPD patient" }));
    expect(await screen.findByText("Test OPD Patient")).toBeDefined();
    expect(await screen.findByText("OPD-1044 · 35 · Female")).toBeDefined();
    expect(receptionMocks.registerOpdPatient).toHaveBeenCalled();
    expect(receptionMocks.loadReceptionRecords).toHaveBeenCalled();
  });

  it("registers a direct IPD admission without preloaded patient records", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fireEvent.click(screen.getByRole("button", { name: "IPD Inpatient" }));
    fillIpdPatientForm("Test IPD Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register IPD patient" }));
    const currentAdmissions = screen.getByRole("region", { name: "Current admissions" });
    expect(await within(currentAdmissions).findByText(/IPD-2036/)).toBeDefined();
    expect(receptionMocks.registerDirectIpdPatient).toHaveBeenCalled();
  });

  it("shows the requested admissions columns and saves bills and advance payments", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fireEvent.click(screen.getByRole("button", { name: "IPD Inpatient" }));
    fillIpdPatientForm("Test Billing Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register IPD patient" }));

    const admissionsTable = await screen.findByRole("table");
    for (const heading of ["Reg No./IP NO.", "Patient info", "Ward/Bed", "DOA", "Mobile no.", "Bills", "Actions"]) {
      expect(within(admissionsTable).getByText(heading)).toBeDefined();
    }

    fireEvent.click(within(admissionsTable).getByRole("button", { name: "+ Add bill" }));
    const billDialog = screen.getByRole("dialog");
    fireEvent.change(within(billDialog).getByLabelText("Service / charge"), { target: { value: "Room charge" } });
    fireEvent.change(within(billDialog).getByLabelText("Rate (₹)"), { target: { value: "850" } });
    fireEvent.click(within(billDialog).getByRole("button", { name: "Create bill" }));
    await waitFor(() => expect(billingMocks.createAdmissionBill).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: "patient-2", admissionId: "admission-1", serviceName: "Room charge", quantity: 1, unitPrice: 850, discount: 0, tax: 0 }),
    ));

    fireEvent.click(screen.getByRole("button", { name: "Add advance for Mr Test Billing Patient" }));
    const advanceDialog = screen.getByRole("dialog");
    fireEvent.change(within(advanceDialog).getByLabelText("Amount (₹)"), { target: { value: "400" } });
    fireEvent.click(within(advanceDialog).getByRole("button", { name: "Save advance and receipt" }));
    await waitFor(() => expect(billingMocks.recordAdmissionPayment).toHaveBeenCalledWith(
      expect.objectContaining({ type: "advance", patientId: "patient-2", admissionId: "admission-1", amount: 400, method: "cash" }),
    ));
  });
});
