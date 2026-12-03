# Staff Mobile Integration Audit (December 2026)

This is a read-only integration audit of the existing Supabase project. No database changes were made.

## Existing records to reuse

| Existing table | Current purpose / fields relevant to staff app |
|---|---|
| `staff_profiles` | Auth-linked staff profile: `user_id`, `display_name`, `role`, `employee_id`, `is_active`, `username`. |
| `employees` | Existing employee master, including employee number, name, job title, department, shift and employment status. |
| `shifts` | Existing shift definitions with start/end times. |
| `attendance_records` | Existing employee/date/status attendance records and late-arrival details. |
| `leave_requests` | Existing employee, leave type, date range, reason and review status. |
| `escalations` + `escalation_events` | Existing staff-report-capable escalation records, assignment and audit events. |
| `inventory_items` + `supply_requests` + `inventory_movements` | Existing stock catalogue, staff-request-shaped records and stock issue history. |

## Integration blockers found

1. **Mobile approval is not yet represented in `staff_profiles`.** The current profile has no one-time mobile approval status, approver or approval timestamp. This must be added with a server-enforced check before mobile access is enabled.
2. **Existing RLS is management-only for key staff workflows.** Current policies for `attendance_records`, `employees`, `shifts`, `leave_requests`, `supply_requests`, `escalations` and `escalation_events` grant access to selected management roles. There are no staff-self-service policies in the audited set. Staff policies must restrict rows to the signed-in user's linked `employee_id`; simply granting the authenticated role is not sufficient.
3. **Attendance is day/status oriented.** `attendance_records` currently has no check-in/check-out timestamps, device verification, GPS evidence or attendance method fields. Confirm the attendance policy and add only the minimum fields required; don't infer punch times from `created_at`.
4. **Overtime has no dedicated request table in the audited schema.** It needs a purpose-built workflow with staff ownership, date/hours/reason, review state and approver audit.
5. **Existing escalation and supply structures are reusable**, but staff submission and self-only read policies are not currently enabled. The supply request table already links to employee and inventory item, while the escalation table captures reporter, department, location and seriousness.
6. **Authentication mapping must be confirmed from the existing web app implementation** before implementing mobile login. Staff use owner-created usernames and passwords; the mobile app must use the same Auth identity mapping and must never create a second staff account.

## Safe implementation sequence

1. Trace the current web app username-to-Supabase-Auth login flow and staff profile creation/reset flow.
2. Design and review the one-time mobile approval state, with approval managed by the owner in User Management and enforced server-side.
3. Add narrowly scoped staff-self RLS and request submission paths for existing tables, preserving all current owner/admin permissions.
4. Agree the attendance method and add audited check-in/check-out fields and validation.
5. Add the overtime request workflow.
6. Connect the mobile screens to the shared records and verify that changes appear in the Owner Web App.
7. Test staff, manager and owner access separately before release.

## Safety boundary

No migrations, table changes, policy changes, sample patient data, or production writes were performed during this audit. The current app shell remains a UI foundation until the authentication and policy work is completed.
