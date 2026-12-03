import { createClient } from "@/lib/supabase/browser";

type EmployeeRow = {
  id: string; employee_number: string; full_name: string; job_title: string;
  department_name: string | null; shift_id: string | null; email: string | null;
  phone: string | null; monthly_salary: number; employment_status: string;
};
type ShiftRow = { id: string; name: string; start_time: string; end_time: string };
type AttendanceRow = { employee_id: string; attendance_date: string; status: string; late_arrival_time: string | null; late_entry_details: string | null };
type LeaveRow = { id: string; employee_id: string; leave_type: string; start_date: string; end_date: string; reason: string; status: string };
type PayrollRunRow = { id: string; payroll_month: string; status: string; total_gross: number; created_at: string };
type EquipmentRow = { id: string; equipment_number: string; name: string; category: string; serial_number: string | null; department_name: string | null; location: string | null; next_service_date: string | null; status: string };
type SupplyRow = { id: string; item_code: string; name: string; category: string; quantity: number; unit: string; reorder_level: number };
type SupplyRequestRow = { id: string; request_number: string; employee_name: string; department_name: string; inventory_item_id: string; quantity: number; reason: string; status: string };
type EscalationRow = { id: string; escalation_number: string; origin: string; title: string; description: string; department_name: string; location: string; reported_by_name: string; reported_at: string; due_at: string; seriousness: string; status: string; status_before_completion: string | null; assigned_employee_id: string | null };

type HospitalInfoRow = { id:string; hospital_name:string; registration_number:string|null; address:string|null; phone:string|null; email:string|null; website:string|null };
type MasterWardRow = { id:string; name:string; code:string|null; ward_type:string|null; floor:string|null; is_active:boolean };
type MasterBedRow = { id:string; ward_id:string; bed_number:string; bed_type:string|null; daily_tariff:number; status:string; is_active:boolean };
type MasterDoctorRow = { id:string; name:string; registration_number:string|null; specialization:string; qualification:string|null; phone:string|null; email:string|null; consultation_fee:number; is_active:boolean };
type MasterServiceRow = { id:string; code:string; name:string; category:string; description:string|null; is_active:boolean };
type MasterTariffRow = { id:string; service_id:string; tariff_name:string; amount:number; effective_from:string; is_active:boolean };

const db = () => createClient();
const throwIfError = (error: { message: string } | null) => { if (error) throw new Error(error.message); };
const employeeMap = (r: EmployeeRow) => ({ id:r.id, employeeNumber:r.employee_number, name:r.full_name, role:r.job_title, department:r.department_name ?? "", shiftId:r.shift_id, email:r.email ?? "", phone:r.phone ?? "", monthlySalary:Number(r.monthly_salary), active:r.employment_status === "active" });
const shiftMap = (r: ShiftRow) => ({ id:r.id, name:r.name, startTime:r.start_time.slice(0,5), endTime:r.end_time.slice(0,5) });
const attendanceMap = (r: AttendanceRow) => ({ employeeId:r.employee_id, date:r.attendance_date, status:r.status as "Present" | "Absent" | "Late entry" | "On leave", lateArrivalTime:r.late_arrival_time?.slice(0,5) ?? "", lateEntryDetails:r.late_entry_details ?? "" });
const leaveMap = (r: LeaveRow) => ({ id:r.id, employeeId:r.employee_id, leaveType:r.leave_type, startDate:r.start_date, endDate:r.end_date, reason:r.reason, status:r.status as "Pending" | "Approved" | "Declined" });
const payrollRunMap = (r: PayrollRunRow) => ({ id:r.id, month:r.payroll_month.slice(0,7), status:r.status as "draft" | "approved" | "paid", totalGross:Number(r.total_gross), createdAt:r.created_at });
const equipmentMap = (r: EquipmentRow) => ({ id:r.id, equipmentNumber:r.equipment_number, name:r.name, category:r.category, serialNumber:r.serial_number ?? "", department:r.department_name ?? "", location:r.location ?? "", nextServiceDate:r.next_service_date ?? "", status:r.status as "Operational" | "Maintenance" | "Out of service" });
const supplyMap = (r: SupplyRow) => ({ id:r.id, itemCode:r.item_code, name:r.name, category:r.category, quantity:Number(r.quantity), unit:r.unit, reorderLevel:Number(r.reorder_level) });
const requestMap = (r: SupplyRequestRow) => ({ id:r.id, requestNumber:r.request_number, employeeName:r.employee_name, department:r.department_name, supplyId:r.inventory_item_id, quantity:Number(r.quantity), reason:r.reason, status:r.status as "Pending" | "Approved" | "Declined" });
const escalationMap = (r: EscalationRow) => ({ id:r.id, number:r.escalation_number, origin:r.origin as "Staff report" | "Owner assignment", title:r.title, description:r.description, department:r.department_name, location:r.location, reportedBy:r.reported_by_name, reportedAt:new Date(r.reported_at).toLocaleString("en-IN"), dueAt:new Date(r.due_at).toLocaleDateString("en-IN"), seriousness:r.seriousness as "Critical" | "High" | "Medium" | "Low", status:r.status as "Due" | "Overdue" | "Completed", statusBeforeCompletion:(r.status_before_completion ?? undefined) as "Due" | "Overdue" | undefined, assignedStaffId:r.assigned_employee_id ?? undefined });

async function findDepartmentId(name: string) {
  const { data, error } = await db().from("departments").select("id").ilike("name", name).maybeSingle();
  throwIfError(error);
  return (data?.id as string | undefined) ?? null;
}

export async function loadEmployeeWorkspace() {
  const client = db();
  const [employees, shifts, attendance, leave, access, payroll] = await Promise.all([
    client.from("employees").select("id,employee_number,full_name,job_title,department_name,shift_id,email,phone,monthly_salary,employment_status").order("full_name"),
    client.from("shifts").select("id,name,start_time,end_time").eq("is_active", true).order("start_time"),
    client.from("attendance_records").select("employee_id,attendance_date,status,late_arrival_time,late_entry_details").order("attendance_date", { ascending: false }).limit(5000),
    client.from("leave_requests").select("id,employee_id,leave_type,start_date,end_date,reason,status").order("created_at", { ascending: false }),
    client.from("staff_access_accounts").select("employee_id,username,access_status,password_configured,password_reset_count"),
    client.from("payroll_runs").select("id,payroll_month,status,total_gross,created_at").order("payroll_month",{ascending:false}).limit(12),
  ]);
  [employees, shifts, attendance, leave, access, payroll].forEach((r) => throwIfError(r.error));
  return {
    employees: (employees.data as EmployeeRow[]).map(employeeMap),
    shifts: (shifts.data as ShiftRow[]).map(shiftMap),
    attendance: (attendance.data as AttendanceRow[]).map(attendanceMap),
    leaveRequests: (leave.data as LeaveRow[]).map(leaveMap),
    payrollRuns: ((payroll.data ?? []) as PayrollRunRow[]).map(payrollRunMap),
    staffAccessAccounts: ((access.data ?? []) as Array<{employee_id:string;username:string;access_status:string;password_configured:boolean;password_reset_count:number}>).map((r) => ({
      employeeId:r.employee_id, username:r.username, status:r.access_status as "Awaiting first login" | "Approval requested" | "Approved",
      passwordConfigured:r.password_configured, passwordResetCount:r.password_reset_count,
    })),
  };
}

export async function saveEmployeeRecord(input: { id?: string; name:string; role:string; department:string; shiftId:string|null; email:string; phone:string; monthlySalary:number; active?:boolean }) {
  const client = db();
  const departmentId = await findDepartmentId(input.department);
  const values = { full_name:input.name, job_title:input.role, department_id:departmentId, department_name:input.department, shift_id:input.shiftId, email:input.email || null, phone:input.phone || null, monthly_salary:input.monthlySalary, employment_status:input.active === false ? "inactive" : "active", updated_at:new Date().toISOString() };
  if (input.id) {
    const { error } = await client.from("employees").update(values).eq("id",input.id);
    throwIfError(error);
  } else {
    const employeeNumber = `EMP-${new Date().getFullYear()}-${Date.now()}`;
    const { error } = await client.from("employees").insert({ ...values, employee_number:employeeNumber });
    throwIfError(error);
  }
}

export async function setEmployeeActive(id:string, active:boolean) {
  const { error } = await db().from("employees").update({ employment_status:active ? "active" : "inactive", updated_at:new Date().toISOString() }).eq("id",id);
  throwIfError(error);
}

export async function saveShift(input:{name:string;startTime:string;endTime:string}) {
  const { error } = await db().from("shifts").insert({name:input.name,start_time:input.startTime,end_time:input.endTime});
  throwIfError(error);
}

export async function saveAttendance(input:{employeeId:string;date:string;status:string;lateArrivalTime?:string;lateEntryDetails?:string}) {
  const client = db();
  const { data:{user}, error:authError } = await client.auth.getUser();
  throwIfError(authError);
  if (input.status === "Unmarked") {
    const { error } = await client.from("attendance_records").delete().eq("employee_id",input.employeeId).eq("attendance_date",input.date);
    throwIfError(error);
    return;
  }
  const { error } = await client.from("attendance_records").upsert({
    employee_id:input.employeeId, attendance_date:input.date, status:input.status,
    late_arrival_time:input.status === "Late entry" && input.lateArrivalTime ? input.lateArrivalTime : null,
    late_entry_details:input.status === "Late entry" ? input.lateEntryDetails ?? null : null,
    marked_by:user?.id ?? null, updated_at:new Date().toISOString(),
  }, { onConflict:"employee_id,attendance_date" });
  throwIfError(error);
}

export async function saveLeaveDecision(id:string,status:"Approved"|"Declined") {
  const client = db();
  const { data:{user}, error:authError } = await client.auth.getUser();
  throwIfError(authError);
  const { error } = await client.from("leave_requests").update({status,reviewed_by:user?.id ?? null,reviewed_at:new Date().toISOString(),updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
}

export async function createPayrollDraft(month:string, employees:Array<{id:string;monthlySalary:number}>) {
  const client = db();
  const { data:{user}, error:authError } = await client.auth.getUser();
  throwIfError(authError);
  const { data:run, error } = await client.from("payroll_runs").insert({
    payroll_month:`${month}-01`, status:"draft",
    total_gross:employees.reduce((sum,e)=>sum+e.monthlySalary,0),
    created_by:user?.id ?? null,
    notes:"Base salary draft only. Attendance, overtime, deductions and statutory calculations are not included.",
  }).select("id").single();
  throwIfError(error);
  const items = employees.map((e)=>({payroll_run_id:run.id,employee_id:e.id,base_salary:e.monthlySalary,allowances:0,deductions:0,gross_pay:e.monthlySalary,net_pay:e.monthlySalary,payment_status:"pending"}));
  if (items.length) {
    const { error:itemError } = await client.from("payroll_items").insert(items);
    if (itemError) {
      await client.from("payroll_runs").delete().eq("id",run.id);
      throw new Error(itemError.message);
    }
  }
  return run.id as string;
}



export type OvertimeRequestRow = { id:string; employee_id:string; overtime_date:string; start_time:string; end_time:string; reason:string; status:"Pending"|"Approved"|"Declined"; created_at:string; employees?:{full_name:string;department_name:string|null}|null };
export type OvertimeRequest = { id:string; employeeId:string; employeeName:string; department:string; date:string; startTime:string; endTime:string; reason:string; status:"Pending"|"Approved"|"Declined"; createdAt:string };

export async function loadOvertimeRequests():Promise<OvertimeRequest[]> {
  const {data,error}=await db().from("staff_overtime_requests").select("id,employee_id,overtime_date,start_time,end_time,reason,status,created_at,employees(full_name,department_name)").order("created_at",{ascending:false});
  throwIfError(error);
  return ((data ?? []) as unknown as OvertimeRequestRow[]).map((r)=>({id:r.id,employeeId:r.employee_id,employeeName:r.employees?.full_name ?? "Unknown employee",department:r.employees?.department_name ?? "General",date:r.overtime_date,startTime:r.start_time.slice(0,5),endTime:r.end_time.slice(0,5),reason:r.reason,status:r.status,createdAt:r.created_at}));
}

export async function saveOvertimeDecision(id:string,status:"Approved"|"Declined") {
  const {error}=await db().rpc("owner_review_staff_overtime",{p_request_id:id,p_status:status});
  throwIfError(error);
}

export async function loadFacilityWorkspace() {
  const client = db();
  const [equipment,supplies,requests] = await Promise.all([
    client.from("equipment").select("id,equipment_number,name,category,serial_number,department_name,location,next_service_date,status").order("created_at",{ascending:false}),
    client.from("inventory_items").select("id,item_code,name,category,quantity,unit,reorder_level").order("name"),
    client.from("supply_requests").select("id,request_number,employee_name,department_name,inventory_item_id,quantity,reason,status").order("created_at",{ascending:false}),
  ]);
  [equipment,supplies,requests].forEach((r)=>throwIfError(r.error));
  return {equipment:(equipment.data as EquipmentRow[]).map(equipmentMap),supplies:(supplies.data as SupplyRow[]).map(supplyMap),supplyRequests:(requests.data as SupplyRequestRow[]).map(requestMap)};
}

export async function createEquipment(input:{name:string;category:string;serialNumber:string;department:string;location:string;nextServiceDate:string;status:string}) {
  const client = db();
  const departmentId = await findDepartmentId(input.department);
  const { error } = await client.from("equipment").insert({
    equipment_number:`EQ-${Date.now()}`,name:input.name,category:input.category,serial_number:input.serialNumber || null,
    department_id:departmentId,department_name:input.department,location:input.location,next_service_date:input.nextServiceDate || null,status:input.status,
  });
  throwIfError(error);
}

export async function changeEquipmentStatus(id:string,status:string) {
  const {error}=await db().from("equipment").update({status,updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
}

export async function createSupply(input:{name:string;category:string;unit:string;quantity:number;reorderLevel:number}) {
  const client=db();
  const {data,error}=await client.from("inventory_items").insert({item_code:`STK-${Date.now()}`,name:input.name,category:input.category,unit:input.unit,quantity:0,reorder_level:input.reorderLevel}).select("id").single();
  throwIfError(error);
  if (input.quantity > 0) {
    const {error:movementError}=await client.rpc("record_inventory_movement",{p_inventory_item_id:data.id,p_movement_type:"restock",p_quantity:input.quantity,p_notes:"Opening stock"});
    if (movementError) {
      await client.from("inventory_items").delete().eq("id",data.id);
      throw new Error(movementError.message);
    }
  }
}

export async function restockInventory(id:string,quantity:number) {
  const {error}=await db().rpc("record_inventory_movement",{p_inventory_item_id:id,p_movement_type:"restock",p_quantity:quantity,p_notes:"Stock received"});
  throwIfError(error);
}

export async function decideSupplyRequest(id:string,status:"Approved"|"Declined") {
  const {error}=await db().rpc("review_supply_request",{p_request_id:id,p_status:status});
  throwIfError(error);
}

export async function loadEscalationWorkspace() {
  const client=db();
  const [escalations,employees]=await Promise.all([
    client.from("escalations").select("id,escalation_number,origin,title,description,department_name,location,reported_by_name,reported_at,due_at,seriousness,status,status_before_completion,assigned_employee_id").order("created_at",{ascending:false}),
    client.rpc("get_active_employee_assignment_directory"),
  ]);
  [escalations,employees].forEach((r)=>throwIfError(r.error));
  return {
    escalations:((escalations.data ?? []) as EscalationRow[]).map(escalationMap),
    staffDirectory:((employees.data ?? []) as Array<{id:string;full_name:string;job_title:string}>).map((r)=>({id:r.id,name:r.full_name,role:r.job_title})),
  };
}

export async function createEscalation(input:{title:string;description:string;department:string;location:string;seriousness:string;dueDate:string;assignedStaffId:string}) {
  const client=db();
  const {data:{user},error:authError}=await client.auth.getUser(); throwIfError(authError);
  const dueAt=new Date(`${input.dueDate}T23:59:59+05:30`).toISOString();
  const {data,error}=await client.from("escalations").insert({
    escalation_number:`ESC-${Date.now()}`,origin:"Owner assignment",title:input.title,description:input.description,
    department_name:input.department,location:input.location,reported_by_name:"Hospital owner",
    reported_at:new Date().toISOString(),due_at:dueAt,seriousness:input.seriousness,
    status:new Date(input.dueDate+"T00:00:00").getTime()<new Date(new Date().toDateString()).getTime()?"Overdue":"Due",
    assigned_employee_id:input.assignedStaffId,created_by:user?.id ?? null,
  }).select("id").single();
  throwIfError(error);
  const {error:eventError}=await client.from("escalation_events").insert({escalation_id:data.id,event_type:"created",details:"Owner created and assigned this work.",actor_user_id:user?.id ?? null});
  throwIfError(eventError);
}

export async function assignEscalation(id:string,employeeId:string) {
  const client=db();
  const {data:{user},error:authError}=await client.auth.getUser(); throwIfError(authError);
  const {error}=await client.from("escalations").update({assigned_employee_id:employeeId,updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
  const {error:eventError}=await client.from("escalation_events").insert({escalation_id:id,event_type:"assigned",details:`Assigned to employee ${employeeId}`,actor_user_id:user?.id ?? null});
  throwIfError(eventError);
}

export async function toggleEscalationCompletion(input:{id:string;status:string;statusBeforeCompletion?:string}) {
  const client=db();
  const {data:{user},error:authError}=await client.auth.getUser(); throwIfError(authError);
  const completing=input.status!=="Completed";
  const nextStatus=completing?"Completed":input.statusBeforeCompletion ?? "Due";
  const {error}=await client.from("escalations").update({
    status:nextStatus,status_before_completion:completing?input.status: null,
    completed_at:completing?new Date().toISOString():null,updated_at:new Date().toISOString(),
  }).eq("id",input.id);
  throwIfError(error);
  const {error:eventError}=await client.from("escalation_events").insert({escalation_id:input.id,event_type:completing?"completed":"reopened",details:`Status changed to ${nextStatus}`,actor_user_id:user?.id ?? null});
  throwIfError(eventError);
}

export async function loadHospitalMaster() {
  const client = db();
  const [info, wards, beds, doctors, services, tariffs] = await Promise.all([
    client.from("hospital_info").select("id,hospital_name,registration_number,address,phone,email,website").limit(1).maybeSingle(),
    client.from("wards").select("id,name,code,ward_type,floor,is_active").order("name"),
    client.from("beds").select("id,ward_id,bed_number,bed_type,daily_tariff,status,is_active").order("bed_number"),
    client.from("hospital_doctors").select("id,name,registration_number,specialization,qualification,phone,email,consultation_fee,is_active").order("name"),
    client.from("hospital_services").select("id,code,name,category,description,is_active").order("name"),
    client.from("hospital_service_tariffs").select("id,service_id,tariff_name,amount,effective_from,is_active").order("effective_from", { ascending: false }),
  ]);
  [info, wards, beds, doctors, services, tariffs].forEach((result) => throwIfError(result.error));
  const hospitalInfo = info.data as HospitalInfoRow | null;
  return {
    hospitalInfo: hospitalInfo ? {
      id:hospitalInfo.id, name:hospitalInfo.hospital_name, registrationNumber:hospitalInfo.registration_number ?? "",
      address:hospitalInfo.address ?? "", phone:hospitalInfo.phone ?? "", email:hospitalInfo.email ?? "", website:hospitalInfo.website ?? "",
    } : null,
    wards: ((wards.data ?? []) as MasterWardRow[]).map((row) => ({
      id:row.id, name:row.name, code:row.code ?? "", wardType:row.ward_type ?? "General", floor:row.floor ?? "", active:row.is_active,
    })),
    beds: ((beds.data ?? []) as MasterBedRow[]).map((row) => ({
      id:row.id, wardId:row.ward_id, bedNumber:row.bed_number, bedType:row.bed_type ?? "General",
      dailyTariff:Number(row.daily_tariff), available:row.status === "available" && row.is_active, active:row.is_active,
    })),
    doctors: ((doctors.data ?? []) as MasterDoctorRow[]).map((row) => ({
      id:row.id, name:row.name, registrationNumber:row.registration_number ?? "", specialization:row.specialization,
      qualification:row.qualification ?? "", phone:row.phone ?? "", email:row.email ?? "",
      consultationFee:Number(row.consultation_fee), active:row.is_active,
    })),
    services: ((services.data ?? []) as MasterServiceRow[]).map((row) => ({
      id:row.id, code:row.code, name:row.name, category:row.category, description:row.description ?? "", active:row.is_active,
    })),
    tariffs: ((tariffs.data ?? []) as MasterTariffRow[]).map((row) => ({
      id:row.id, serviceId:row.service_id, tariffName:row.tariff_name,
      amount:Number(row.amount), effectiveFrom:row.effective_from, active:row.is_active,
    })),
  };
}

export async function saveHospitalInfo(input:{id?:string;name:string;registrationNumber:string;address:string;phone:string;email:string;website:string}) {
  const values = {
    hospital_name:input.name, registration_number:input.registrationNumber || null, address:input.address || null,
    phone:input.phone || null, email:input.email || null, website:input.website || null, updated_at:new Date().toISOString(),
  };
  if (input.id) {
    const { error } = await db().from("hospital_info").update(values).eq("id",input.id);
    throwIfError(error);
  } else {
    const { error } = await db().from("hospital_info").insert(values);
    throwIfError(error);
  }
}

export async function createHospitalWard(input:{name:string;totalBeds:number}) {
  if (!Number.isInteger(input.totalBeds) || input.totalBeds < 1 || input.totalBeds > 500) {
    throw new Error("Total beds must be a whole number between 1 and 500.");
  }
  const client = db();
  const { data:ward, error:wardError } = await client.from("wards").insert({
    name:input.name,
    code:`WARD-${Date.now()}`,
    ward_type:"General",
    floor:null,
  }).select("id").single();
  throwIfError(wardError);

  const bedRows = Array.from({length:input.totalBeds}, (_, index) => ({
    ward_id:ward.id,
    bed_number:String(index + 1),
    bed_type:"General",
    daily_tariff:0,
    status:"available",
    is_active:true,
  }));
  const { error:bedError } = await client.from("beds").insert(bedRows);
  if (bedError) {
    await client.from("wards").delete().eq("id",ward.id);
    throw new Error(`Ward was not saved because its beds could not be created: ${bedError.message}`);
  }
}

export async function setHospitalWardActive(id:string,active:boolean) {
  const { error } = await db().from("wards").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
}

export async function createHospitalBed(input:{wardId:string;bedNumber:string;bedType:string;dailyTariff:number}) {
  const { error } = await db().from("beds").insert({
    ward_id:input.wardId, bed_number:input.bedNumber, bed_type:input.bedType,
    daily_tariff:input.dailyTariff, status:"available", is_active:true,
  });
  throwIfError(error);
}

export async function createHospitalDoctor(input:{name:string;registrationNumber:string;specialization:string;qualification:string;phone:string;email:string;consultationFee:number}) {
  const { error } = await db().from("hospital_doctors").insert({
    name:input.name, registration_number:input.registrationNumber || null, specialization:input.specialization,
    qualification:input.qualification || null, phone:input.phone || null, email:input.email || null,
    consultation_fee:input.consultationFee,
  });
  throwIfError(error);
}

export async function setHospitalDoctorActive(id:string,active:boolean) {
  const { error } = await db().from("hospital_doctors").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
}

export async function createHospitalService(input:{code:string;name:string;category:string;description:string}) {
  const { error } = await db().from("hospital_services").insert({
    code:input.code, name:input.name, category:input.category, description:input.description || null,
  });
  throwIfError(error);
}

export async function setHospitalServiceActive(id:string,active:boolean) {
  const { error } = await db().from("hospital_services").update({is_active:active,updated_at:new Date().toISOString()}).eq("id",id);
  throwIfError(error);
}

export async function createHospitalServiceTariff(input:{serviceId:string;tariffName:string;amount:number;effectiveFrom:string}) {
  const { error } = await db().from("hospital_service_tariffs").insert({
    service_id:input.serviceId, tariff_name:input.tariffName, amount:input.amount, effective_from:input.effectiveFrom,
  });
  throwIfError(error);
}
