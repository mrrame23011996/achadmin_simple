# ACH Admin

The ACH Admin web app is in [`web/`](./web); it uses Next.js, React, TypeScript, and Supabase. Authentication, Reception, OPD/IPD, discharge, billing, payments, Employee Management, shifts, attendance, leave decisions, payroll drafts, Facilities inventory, equipment, supply-request reviews, and owner-created escalations are connected to Supabase. Their screens load and save database records using role-based RLS policies.

## Requirements

- Node.js 20.9 or later
- npm

## Run locally

```bash
cd web
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). In VS Code or Codespaces, forward port 3000 if prompted.

## Supabase owner access

1. Copy `web/.env.example` to `web/.env.local`.
2. Set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` using the project URL and publishable/anon key from your Supabase project's API settings. These are public client values; never put a service-role key in the app.
3. In Supabase Authentication settings, disable public sign-ups. The initial owner account remains an email/password account provisioned from Supabase Authentication → Users. The owner signs in with their existing email address.
4. The owner creates staff accounts in User Management by entering a display name, unique username, initial password, and role. Staff sign in using the username and password; no staff invitation email is sent. The app maps usernames to non-deliverable internal Auth identities, while the actual password is managed only by Supabase Auth. The owner can reset a staff password from User Management and securely share the new password. Do not store or send passwords in chat, email, or hospital database records.

The overview route uses the Supabase session cookie and redirects signed-out visitors to the sign-in page. The overview logout button ends the session. Authentication and the listed operational modules use the connected Supabase project. The `employees`, `shifts`, `attendance_records`, `leave_requests`, `payroll_runs`, `payroll_items`, `equipment`, `inventory_items`, `inventory_movements`, `supply_requests`, `escalations`, and `escalation_events` tables have RLS enabled. Inventory restock and supply-request approval use database functions with role checks and atomic stock updates. Escalation staff assignment uses a restricted directory RPC that does not expose salary/contact fields.

The hospital overview is available at `/overview`. The summary metrics area intentionally remains blank until live metrics are wired to their source tables; it does not display fabricated hospital figures.

The Reception tab loads and saves patient registration, OPD visits, IPD admissions, discharge records, bills, and payments through Supabase.

The Escalation inbox loads live escalation records, supports owner-created work, active-employee assignment, completion/reopening, and audit events. Staff self-service incident reporting and push notifications are not implemented yet.

The Employees tab loads and saves employee records, shifts, attendance, late-entry details, and leave decisions. Payroll can save a monthly draft with one item per active employee. Payroll drafts currently use monthly base salary only; they do not calculate deductions, overtime, attendance adjustments, tax, PF/ESI, or other statutory rules. Do not approve or pay a draft until the hospital has defined and verified its payroll policy.

The Employees area retains its existing Staff Access metadata for employee-linked attendance features. User Management is the authoritative account control: it creates username/password staff logins, assigns existing roles, suspends access, and lets the owner reset staff passwords. Existing owner email login and pre-existing account records are preserved. The employee-linked `staff_access_accounts` table is not reused for authentication.

The Facilities tab loads and saves equipment and inventory. Restocking is recorded in `inventory_movements`; approving a pending supply request checks stock and records the issue in one database transaction. Staff self-service supply-request submission is not connected yet.

To run the overview prototype on its own development port, start it from `web/` with `npm run dev:overview` and open [http://localhost:3001/overview](http://localhost:3001/overview). It uses a separate Next.js build directory so it can run alongside the default development server.

## Test and validate

Run these from `web/`:

```bash
npm test          # Run component tests once
npm run test:watch
npm run lint
npm run typecheck
npm run build
npm run check     # Run lint, typecheck, tests, and production build
```

To serve a production build locally, run `npm run build` followed by `npm start`.
