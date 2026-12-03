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

const { replace, refresh, signOut, getUser, from } = vi.hoisted(() => ({
  replace: vi.fn(), refresh: vi.fn(), signOut: vi.fn(), getUser: vi.fn(async () => ({ data: { user: { id: "owner-id" } }, error: null })), from: vi.fn(() => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "owner", is_active: true, web_access_enabled: true }, error: null }), order: async () => ({ data: [], error: null }) }) }) })),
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
  const updateOpdPatient = vi.fn(async (input: Record<string, unknown>) => {
    const patient = state.opdPatients.find((item) => item.patientId === String(input.patientId));
    if (patient) Object.assign(patient, { name: input.name, age: input.age, gender: input.gender, address: input.address, phone: input.phone });
  });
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
  return { state, reset, loadReceptionRecords, updateOpdPatient, registerOpdPatient, registerDirectIpdPatient, admitExistingOpdPatient, dischargeAdmission };
});

type TestStaffMember = { id: string; name: string; role: string };

type TestEmployee = {
  id: string; employeeNumber: string; name: string; role: string; department: string;
  shiftId: string | null; email: string; phone: string; monthlySalary: number; active: boolean;
};

const operationsMocks = vi.hoisted(() => ({
  loadEmployeeWorkspace: vi.fn(async () => ({ employees: [] as TestEmployee[], shifts: [] as Array<{id:string;name:string;startTime:string;endTime:string}>, attendance: [] as Array<{employeeId:string;date:string;status:string;lateArrivalTime:string;lateEntryDetails:string}>, leaveRequests: [] as Array<{id:string;employeeId:string;leaveType:string;startDate:string;endDate:string;reason:string;status:string}>, staffAccessAccounts: [] as Array<{employeeId:string;username:string;status:string;passwordConfigured:boolean;passwordResetCount:number}>, payrollRuns: [] as Array<{id:string;month:string;status:"draft"|"approved"|"paid";totalGross:number;createdAt:string}> })),
  saveEmployeeRecord: vi.fn(async () => undefined),
  saveShift: vi.fn(async () => undefined),
  saveAttendance: vi.fn(async () => undefined),
  saveLeaveDecision: vi.fn(async () => undefined),
  loadOvertimeRequests: vi.fn(async () => []),
  saveOvertimeDecision: vi.fn(async () => undefined),
  setEmployeeActive: vi.fn(async () => undefined),
  createPayrollDraft: vi.fn(async () => "payroll-run-id"),
  loadFacilityWorkspace: vi.fn(async () => ({ equipment: [], supplies: [], supplyRequests: [] })),
  createEquipment: vi.fn(async () => undefined),
  changeEquipmentStatus: vi.fn(async () => undefined),
  createSupply: vi.fn(async () => undefined),
  restockInventory: vi.fn(async () => undefined),
  decideSupplyRequest: vi.fn(async () => undefined),
  loadEscalationWorkspace: vi.fn(async () => ({ escalations: [] as Array<Record<string, unknown>>, staffDirectory: [] as TestStaffMember[] })),
  createEscalation: vi.fn(async () => undefined),
  assignEscalation: vi.fn(async () => undefined),
  toggleEscalationCompletion: vi.fn(async () => undefined),
  loadHospitalMaster: vi.fn(async () => ({ hospitalInfo:null, wards:[], beds:[], doctors:[], services:[], tariffs:[] })),
  saveHospitalInfo: vi.fn(async () => undefined),
  createHospitalWard: vi.fn(async () => undefined),
  setHospitalWardActive: vi.fn(async () => undefined),
  createHospitalBed: vi.fn(async () => undefined),
  createHospitalDoctor: vi.fn(async () => undefined),
  setHospitalDoctorActive: vi.fn(async () => undefined),
  createHospitalService: vi.fn(async () => undefined),
  setHospitalServiceActive: vi.fn(async () => undefined),
  createHospitalServiceTariff: vi.fn(async () => undefined),
}));

vi.mock("@/lib/hospital/operations", () => operationsMocks);

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace, refresh }),
}));

vi.mock("@/lib/supabase/browser", () => ({
  createClient: () => ({
    auth: { signOut, getUser },
    from,
    functions: { invoke: vi.fn(async () => ({ data: { users: [] }, error: null })) },
  }),
}));


const billingMocks = vi.hoisted(() => ({
  loadAdmissionBilling: vi.fn(async () => ({ bills: [], payments: [] })),
  loadOpdBilling: vi.fn(async () => ({ bills: [], payments: [] })),
  createOpdBill: vi.fn(async () => ({ bill_number: "BILL-2026-OPD-000001", bill_id: "opd-bill-1" })),
  recordOpdBillPayment: vi.fn(async () => ({ receipt_number: "RCPT-2026-OPD-000001" })),
  loadIpdChargeOptions: vi.fn(async () => ({ bed: null, billableDays: 1, doctors: [], services: [], referringDoctor: null })),
  createAdmissionBill: vi.fn(async () => ({ bill_number: "BILL-2026-000001" })),
  recordAdmissionPayment: vi.fn(async () => ({ receipt_number: "RCPT-2026-000001" })),
  updateAdmissionPatient: vi.fn(async () => undefined),
}));

vi.mock("@/lib/hospital/billing", () => billingMocks);

vi.mock("@/lib/hospital/reception", () => ({
  loadIpdMasterOptions: vi.fn(async () => ({ wards: [{ id: "ward-1", name: "Medical" }], beds: [{ id: "bed-1", wardId: "ward-1", bedNumber: "12" }] })),
  loadReceptionRecords: receptionMocks.loadReceptionRecords,
  registerOpdPatient: receptionMocks.registerOpdPatient,
  updateOpdPatient: receptionMocks.updateOpdPatient,
  registerDirectIpdPatient: receptionMocks.registerDirectIpdPatient,
  admitExistingOpdPatient: receptionMocks.admitExistingOpdPatient,
  dischargeAdmission: receptionMocks.dischargeAdmission,
}));

afterEach(() => {
  cleanup();
  replace.mockReset();
  refresh.mockReset();
  signOut.mockReset();
  getUser.mockReset();
  from.mockReset();
  getUser.mockResolvedValue({ data: { user: { id: "owner-id" } }, error: null });
  from.mockReturnValue({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { role: "owner", is_active: true, web_access_enabled: true }, error: null }), order: async () => ({ data: [], error: null }) }) }) });
  receptionMocks.reset();
  receptionMocks.loadReceptionRecords.mockClear();
  receptionMocks.registerOpdPatient.mockClear();
  receptionMocks.registerDirectIpdPatient.mockClear();
  receptionMocks.admitExistingOpdPatient.mockClear();
  receptionMocks.dischargeAdmission.mockClear();
  billingMocks.loadAdmissionBilling.mockClear();
  billingMocks.loadOpdBilling.mockReset();
  billingMocks.loadOpdBilling.mockResolvedValue({ bills: [], payments: [] });
  billingMocks.createOpdBill.mockClear();
  billingMocks.recordOpdBillPayment.mockClear();
  billingMocks.loadIpdChargeOptions.mockClear();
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

async function fillIpdPatientForm(name: string) {
  await screen.findByRole("option", { name: "Medical" });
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
  fireEvent.change(screen.getByLabelText("Bed No (optional)"), {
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

    fireEvent.click(screen.getByRole("button", { name: "Requests & Escalations" }));
    fireEvent.click(screen.getByRole("button", { name: "Reported Issues" }));
    expect(screen.getByText("No escalation reports match these filters.")).toBeDefined();
    expect(screen.queryByText("Oxygen outlet pressure fluctuating")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Facilities" }));
    expect(screen.getByText("No equipment matches this search.")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Requests & Escalations" }));
    fireEvent.click(screen.getByRole("button", { name: "Supply Requests" }));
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
    fireEvent.click(screen.getByRole("button", { name: "Add employee" }));
    await waitFor(() => expect(operationsMocks.saveEmployeeRecord).toHaveBeenCalledWith(expect.objectContaining({ name: "Test Staff", role: "Nurse", department: "Nursing", monthlySalary: 25000 })));

    fireEvent.click(screen.getByRole("tab", { name: "Shifts" }));
    fireEvent.change(screen.getByLabelText("Shift name"), { target: { value: "Night" } });
    fireEvent.change(screen.getByLabelText("Start time"), { target: { value: "20:00" } });
    fireEvent.change(screen.getByLabelText("End time"), { target: { value: "08:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Create custom shift" }));
    await waitFor(() => expect(operationsMocks.saveShift).toHaveBeenCalledWith({ name: "Night", startTime: "20:00", endTime: "08:00" }));
  });

  it("persists attendance and creates a monthly payroll draft", async () => {
    operationsMocks.loadEmployeeWorkspace.mockResolvedValue({
      employees: [{ id: "employee-uuid", employeeNumber: "EMP-TEST-1", name: "Test Staff", role: "Nurse", department: "Nursing", shiftId: null, email: "", phone: "", monthlySalary: 25000, active: true }],
      shifts: [], attendance: [], leaveRequests: [], staffAccessAccounts: [], payrollRuns: [{ id: "run-1", month: "2026-11", status: "draft" as const, totalGross: 25000, createdAt: "2026-11-30T10:00:00Z" }],
    });
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Employees" }));
    fireEvent.click(screen.getByRole("tab", { name: "Attendance" }));
    const attendanceControl = await screen.findByRole("combobox", { name: "Attendance for Test Staff" });
    fireEvent.change(attendanceControl, { target: { value: "Present" } });
    await waitFor(() => expect(operationsMocks.saveAttendance).toHaveBeenCalledWith(expect.objectContaining({ employeeId: "employee-uuid", status: "Present" })));

    fireEvent.click(screen.getByRole("tab", { name: "Monthly Payroll" }));
    fireEvent.click(screen.getByRole("button", { name: "Save payroll draft" }));
    await waitFor(() => expect(operationsMocks.createPayrollDraft).toHaveBeenCalledWith(expect.stringMatching(/^\d{4}-\d{2}$/), [expect.objectContaining({ id: "employee-uuid", monthlySalary: 25000 })]));
    expect(await screen.findByText(/DRAFT/)).toBeDefined();
  });

  it("saves equipment registrations through Supabase", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Facilities" }));
    fireEvent.click(screen.getByRole("button", { name: "Register equipment" }));
    fireEvent.change(screen.getByLabelText("Equipment name"), { target: { value: "Oxygen concentrator" } });
    fireEvent.change(screen.getByLabelText("Category"), { target: { value: "Respiratory" } });
    fireEvent.change(screen.getByLabelText("Serial or asset number"), { target: { value: "OXY-TEST-1" } });
    fireEvent.change(screen.getByLabelText("Department"), { target: { value: "Respiratory" } });
    fireEvent.change(screen.getByLabelText("Location"), { target: { value: "Ward 1" } });
    fireEvent.click(screen.getByRole("button", { name: "Save equipment" }));
    await waitFor(() => expect(operationsMocks.createEquipment).toHaveBeenCalledWith(expect.objectContaining({ name: "Oxygen concentrator", category: "Respiratory", serialNumber: "OXY-TEST-1", department: "Respiratory", location: "Ward 1" })));
  });

  it("creates owner-assigned escalations using the live staff directory", async () => {
    operationsMocks.loadEscalationWorkspace.mockResolvedValueOnce({
      escalations: [],
      staffDirectory: [{ id: "employee-uuid", name: "Test Staff", role: "Nurse" }],
    });
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Requests & Escalations" }));
    fireEvent.click(screen.getByRole("button", { name: "Reported Issues" }));
    fireEvent.click(screen.getByRole("button", { name: "Assign other work" }));
    await screen.findByRole("option", { name: "Test Staff · Nurse" });
    fireEvent.change(screen.getByLabelText("Work title"), { target: { value: "Check oxygen outlet" } });
    fireEvent.change(screen.getByLabelText("Work details"), { target: { value: "Inspect the outlet and report findings." } });
    fireEvent.change(screen.getByLabelText("Department or team"), { target: { value: "Facilities" } });
    fireEvent.change(screen.getByLabelText("Location"), { target: { value: "Ward 1" } });
    fireEvent.change(screen.getByLabelText("Due date"), { target: { value: "2099-01-01" } });
    await screen.findByRole("option", { name: "Test Staff · Nurse" });
    fireEvent.change(screen.getByLabelText("Assign direct work to staff"), { target: { value: "employee-uuid" } });
    fireEvent.click(screen.getByRole("button", { name: "Create and assign work" }));
    await waitFor(() => expect(operationsMocks.createEscalation).toHaveBeenCalledWith(expect.objectContaining({ title: "Check oxygen outlet", assignedStaffId: "employee-uuid", department: "Facilities" })));
  });

  it("registers an OPD patient and retrieves it from the reception records", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fillPatientForm("Test OPD Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register OPD patient" }));
    expect((await screen.findAllByText("Test OPD Patient")).length).toBeGreaterThan(0);
    expect(await screen.findByText("OPD-1044 · 35 · Female")).toBeDefined();
    expect(receptionMocks.registerOpdPatient).toHaveBeenCalled();
    expect(receptionMocks.loadReceptionRecords).toHaveBeenCalled();
  });


  it("edits an OPD patient's registration details without creating another visit", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fillPatientForm("Original OPD Name");
    fireEvent.click(screen.getByRole("button", { name: "Register OPD patient" }));
    fireEvent.click(await screen.findByRole("button", { name: "Edit details for Original OPD Name" }));
    const dialog = screen.getByRole("dialog", { name: "Edit OPD patient details" });
    fireEvent.change(within(dialog).getByLabelText("Patient name"), { target: { value: "Corrected Patient Name" } });
    fireEvent.change(within(dialog).getByLabelText("Phone number"), { target: { value: "9876543210" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Save corrections" }));
    await waitFor(() => expect(receptionMocks.updateOpdPatient).toHaveBeenCalledWith(expect.objectContaining({
      patientId: "patient-1", name: "Corrected Patient Name", phone: "9876543210",
    })));
    expect(receptionMocks.state.opdPatients).toHaveLength(1);
  });

  it("creates OPD bills and records payments against the selected OPD visit", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fillPatientForm("OPD Billing Test");
    fireEvent.click(screen.getByRole("button", { name: "Register OPD patient" }));
    fireEvent.click(await screen.findByText("Billing & payments"));
    const billingCard = await screen.findByRole("article", { name: "OPD billing for OPD Billing Test" });
    fireEvent.click(within(billingCard).getByRole("button", { name: "+ Create OPD bill" }));
    const billDialog = screen.getByRole("dialog", { name: "Create outpatient bill" });
    fireEvent.change(within(billDialog).getByLabelText("Service / charge"), { target: { value: "Consultation" } });
    fireEvent.change(within(billDialog).getByLabelText("Rate (₹)"), { target: { value: "500" } });
    fireEvent.click(within(billDialog).getByRole("button", { name: "Create OPD bill" }));
    await waitFor(() => expect(billingMocks.createOpdBill).toHaveBeenCalledWith(expect.objectContaining({
      patientId: "patient-1", visitId: "visit-1",
      items: [{ serviceName: "Consultation", description: "", quantity: 1, unitPrice: 500 }],
      discount: 0, tax: 0,
    })));
  });

  it("registers a direct IPD admission without preloaded patient records", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fireEvent.click(screen.getByRole("button", { name: "IPD Inpatient" }));
    await fillIpdPatientForm("Test IPD Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register IPD patient" }));
    const currentAdmissions = screen.getByRole("region", { name: "Current admissions" });
    expect(await within(currentAdmissions).findByText(/IPD-2036/)).toBeDefined();
    expect(receptionMocks.registerDirectIpdPatient).toHaveBeenCalled();
  });

  it("shows the requested admissions columns and saves bills and advance payments", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Reception" }));
    fireEvent.click(screen.getByRole("button", { name: "IPD Inpatient" }));
    await fillIpdPatientForm("Test Billing Patient");
    fireEvent.click(screen.getByRole("button", { name: "Register IPD patient" }));

    const admissionCard = await screen.findByRole("article", { name: "Admission for Mr Test Billing Patient" });
    expect(within(admissionCard).getByText("Registration no.")).toBeDefined();
    expect(within(admissionCard).getByText("Ward / Bed")).toBeDefined();
    expect(within(admissionCard).getByText("Admitted on")).toBeDefined();
    expect(within(admissionCard).getByText("Mobile")).toBeDefined();
    expect(screen.queryByRole("table")).toBeNull();
    expect(screen.queryByText("Reg No./IP NO.")).toBeNull();

    fireEvent.click(within(admissionCard).getByRole("button", { name: "+ Add bill" }));
    const billDialog = screen.getByRole("dialog");
    await waitFor(() => expect(within(billDialog).getByRole("button", { name: "Create bill" }).hasAttribute("disabled")).toBe(false));
    fireEvent.change(within(billDialog).getByLabelText("Service / charge"), { target: { value: "Room charge" } });
    fireEvent.change(within(billDialog).getByLabelText("Rate (₹)"), { target: { value: "850" } });
    fireEvent.click(within(billDialog).getByRole("button", { name: "Create bill" }));
    await waitFor(() => expect(billingMocks.createAdmissionBill).toHaveBeenCalledWith(
      expect.objectContaining({ patientId: "patient-2", admissionId: "admission-1", items: [{ serviceName: "Room charge", description: "", quantity: 1, unitPrice: 850 }], discount: 0, tax: 0 }),
    ));

    fireEvent.click(screen.getByRole("button", { name: "Add advance for Mr Test Billing Patient" }));
    const advanceDialog = screen.getByRole("dialog");
    fireEvent.change(within(advanceDialog).getByLabelText("Amount (₹)"), { target: { value: "400" } });
    fireEvent.click(within(advanceDialog).getByRole("button", { name: "Save advance and receipt" }));
    await waitFor(() => expect(billingMocks.recordAdmissionPayment).toHaveBeenCalledWith(
      expect.objectContaining({ type: "advance", patientId: "patient-2", admissionId: "admission-1", amount: 400, method: "cash" }),
    ));
  });

  it("opens Hospital Master and exposes all required master sections", async () => {
    render(<OverviewDashboard />);
    fireEvent.click(screen.getByRole("button", { name: "Hospital Master" }));
    expect(await screen.findByText("Maintain core hospital information and operational masters.")).toBeDefined();
    expect(screen.getByRole("tab", { name: "Hospital Info" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Wards & Beds" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Doctors" })).toBeDefined();
    expect(screen.getByRole("tab", { name: "Services & Tariff" })).toBeDefined();
  });
});
