-- One-time owner approval gate for staff mobile access.
-- Existing staff accounts default to pending approval; no employee records are changed.
alter table public.staff_profiles
  add column if not exists mobile_access_approved boolean not null default false,
  add column if not exists mobile_access_approved_at timestamptz,
  add column if not exists mobile_access_approved_by uuid references public.staff_profiles(user_id) on delete set null;

comment on column public.staff_profiles.mobile_access_approved is
  'Owner-controlled one-time approval gate for the staff mobile application.';
comment on column public.staff_profiles.mobile_access_approved_at is
  'Timestamp when the owner most recently approved mobile access.';
comment on column public.staff_profiles.mobile_access_approved_by is
  'Owner user ID that most recently approved mobile access.';
