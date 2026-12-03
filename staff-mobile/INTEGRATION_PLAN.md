# Staff Mobile Integration Audit and Build Plan

## Existing records reused

| Existing table | Current purpose |
|---|---|
| `staff_profiles` | Auth-linked staff identity: `user_id`, `display_name`, `role`, `employee_id`, `is_active`, `username`. |
| `employees` | Employee master, department, job title, shift and employment status. |
| `shifts` | Existing shift definitions. |
| `attendance_records` | Existing employee/date/status attendance records. |
| `leave_requests` | Existing employee leave requests and review status. |
| `escalations` / `escalation_events` | Existing problem reporting, assignment and audit records. |
| `inventory_items` / `supply_requests` / `inventory_movements` | Existing stock catalogue, request records and stock issue history. |

## Current code in this branch

1. Android-first Expo / React Native application under `staff-mobile/`.
2. Shared username/password convention used by the Owner Web App (`username@staff.achadmin.invalid`).
3. Session persistence through Expo SecureStore.
4. Staff profile lookup using the authenticated user's own `staff_profiles` row.
5. Inactive accounts are blocked; accounts without mobile approval remain on a pending-approval screen.
6. Owner User Management has an approve/revoke mobile access control.
7. The existing owner-only `manage-staff-access` Edge Function handles the approval action and records approver + timestamp.
8. Migration `20261203170000_add_staff_mobile_approval.sql` adds approval fields to the existing `staff_profiles` table. It defaults all existing accounts to not approved. This migration is in the PR only and has NOT been applied to production.

## Important remaining security and workflow work

- Staff-self RLS policies are not yet enabled for attendance, leave, escalation or supply submissions. Existing policies are management-focused. Do not ship write workflows until policies bind every row to the authenticated user's linked employee record and check active/approved mobile access.
- Attendance records currently lack explicit check-in/check-out timestamps and device/location evidence. Confirm the desired attendance verification method and add validated server-side punch logic.
- Overtime needs a dedicated request workflow.
- Existing escalation and supply tables can likely be reused after their required fields, status transitions and self-only policies are verified.
- Recheck mobile approval and account active status on app resume and enforce access at the database / Edge Function layer, not only in the app UI.

## Release sequence

1. Review and merge the code PR only after checks pass.
2. Apply the approval migration, deploy the updated Edge Function and Owner Web App together.
3. Configure Expo public Supabase URL and anon key.
4. Build and test Android APK using a test staff account: pending, approved, revoked, inactive and sign-out cases.
5. Add attendance check-in/out and audit trail.
6. Add leave, overtime, escalation and supply request workflows with staff-self RLS.
7. Verify each staff submission appears in the Owner Web App without duplicate records.

No production migration or deployment has been performed as part of this branch work.
