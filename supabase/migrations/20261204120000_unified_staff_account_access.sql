-- Unified staff identity and independent web/mobile access.
-- Existing employee rows and Auth users are preserved. Existing non-owner web access stays enabled.
alter table public.staff_profiles
  add column if not exists staff_app_role text,
  add column if not exists web_access_enabled boolean not null default true;

update public.staff_profiles
set staff_app_role = case role
  when 'reception' then 'reception'
  when 'billing' then 'billing'
  when 'hr' then 'hr'
  when 'facilities' then 'facilities'
  when 'clinical' then 'clinical'
  when 'admin' then 'general'
  when 'staff' then 'general'
  else null
end
where staff_app_role is null and role <> 'owner';

alter table public.staff_profiles
  drop constraint if exists staff_profiles_staff_app_role_check;
alter table public.staff_profiles
  add constraint staff_profiles_staff_app_role_check
  check (staff_app_role is null or staff_app_role in
    ('reception','nursing','clinical','billing','hr','facilities','general'));

create unique index if not exists staff_profiles_employee_id_unique
  on public.staff_profiles(employee_id) where employee_id is not null;

comment on column public.staff_profiles.staff_app_role is
  'Staff mobile app role, independent of the web administration role.';
comment on column public.staff_profiles.web_access_enabled is
  'Owner-controlled permission to enter the hospital administration web app.';

-- Mobile access is automatic for active accounts with a linked active employee and staff role.
-- The legacy mobile approval fields remain for backwards compatibility but are no longer gates.
create or replace function public.staff_mobile_context()
returns table(user_id uuid, employee_id uuid, display_name text, department_name text)
language sql stable security definer set search_path = public, auth
as $$
  select p.user_id, p.employee_id, p.display_name, coalesce(e.department_name, 'General')
  from public.staff_profiles p
  join public.employees e on e.id = p.employee_id
  where p.user_id = auth.uid()
    and p.is_active
    and p.staff_app_role is not null
    and e.employment_status = 'active'
$$;

drop policy if exists staff_mobile_geofence_read on public.staff_mobile_attendance_settings;
create policy staff_mobile_geofence_read on public.staff_mobile_attendance_settings
for select to authenticated using (
  exists (
    select 1 from public.staff_profiles p
    join public.employees e on e.id = p.employee_id
    where p.user_id = auth.uid()
      and p.is_active
      and p.staff_app_role is not null
      and e.employment_status = 'active'
  )
);

-- Web role checks must also require the separate web access permission.
create or replace function private.has_hospital_role(allowed_roles text[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.staff_profiles p
    where p.user_id = (select auth.uid())
      and p.is_active = true
      and p.role = any(allowed_roles)
      and (p.role = 'owner' or p.web_access_enabled = true)
  );
$$;

revoke all on function private.has_hospital_role(text[]) from public, anon;
grant execute on function private.has_hospital_role(text[]) to authenticated;

-- Allow selfie fallback uploads for any active Staff App account, without a separate approval step.
drop policy if exists staff_selfie_upload_own on storage.objects;
create policy staff_selfie_upload_own on storage.objects
for insert to authenticated with check (
  bucket_id = 'staff-attendance-selfies'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1 from public.staff_profiles p
    join public.employees e on e.id = p.employee_id
    where p.user_id = auth.uid()
      and p.is_active
      and p.staff_app_role is not null
      and e.employment_status = 'active'
  )
);
