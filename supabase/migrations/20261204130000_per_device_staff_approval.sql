-- One-time approval per physical staff phone.
-- Usernames, passwords, account roles and account activation remain managed only in User Management.

create table if not exists public.staff_mobile_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  employee_id uuid not null references public.employees(id) on delete cascade,
  device_key text not null,
  device_name text not null,
  platform text not null check (platform in ('ios','android')),
  session_id uuid not null,
  status text not null default 'pending' check (status in ('pending','approved','rejected','revoked')),
  created_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  unique (user_id, device_key)
);
create index if not exists staff_mobile_devices_status_created_idx
  on public.staff_mobile_devices(status, created_at desc);
create index if not exists staff_mobile_devices_user_status_idx
  on public.staff_mobile_devices(user_id, status);
alter table public.staff_mobile_devices enable row level security;
revoke all on public.staff_mobile_devices from anon, authenticated;


-- Keep the direct selfie-upload path behind the same approved-device gate.
drop policy if exists staff_selfie_upload_own on storage.objects;
create policy staff_selfie_upload_own on storage.objects
for insert to authenticated with check (
  bucket_id = 'staff-attendance-selfies'
  and (storage.foldername(name))[1] = auth.uid()::text
  and exists (
    select 1
    from public.staff_mobile_devices d
    where d.user_id = auth.uid()
      and d.session_id = nullif(auth.jwt()->>'session_id','')::uuid
      and d.status = 'approved'
  )
);

comment on table public.staff_mobile_devices is
  'One-time owner approval for each registered Staff App phone. Device key is stored in OS secure storage.';

create or replace function public.staff_register_mobile_device(
  p_device_key text,
  p_device_name text,
  p_platform text
) returns jsonb
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_user_id uuid := auth.uid();
  v_employee_id uuid;
  v_session_id uuid;
  v_status text;
begin
  if v_user_id is null then raise exception 'Please sign in to request phone approval.'; end if;
  v_session_id := nullif(auth.jwt()->>'session_id','')::uuid;
  if v_session_id is null then raise exception 'Your sign-in session is invalid. Sign in again.'; end if;
  if p_device_key is null or length(p_device_key) < 20 or length(p_device_key) > 128
    or p_device_name is null or length(trim(p_device_name)) < 2 or length(p_device_name) > 80
    or p_platform not in ('ios','android') then
    raise exception 'Valid phone details are required.';
  end if;

  select p.employee_id into v_employee_id
  from public.staff_profiles p
  join public.employees e on e.id = p.employee_id
  where p.user_id = v_user_id and p.is_active
    and p.staff_app_role is not null and e.employment_status = 'active';
  if v_employee_id is null then raise exception 'This account is not active for the Staff App.'; end if;

  insert into public.staff_mobile_devices(
    user_id, employee_id, device_key, device_name, platform, session_id, status, last_seen_at
  ) values (
    v_user_id, v_employee_id, p_device_key, trim(p_device_name), p_platform, v_session_id, 'pending', now()
  )
  on conflict (user_id, device_key) do update set
    employee_id = excluded.employee_id,
    device_name = excluded.device_name,
    platform = excluded.platform,
    session_id = excluded.session_id,
    last_seen_at = now(),
    status = case when staff_mobile_devices.status = 'rejected' then 'pending' else staff_mobile_devices.status end
  returning status into v_status;

  return jsonb_build_object('status', v_status);
end;
$$;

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
    and exists (
      select 1 from public.staff_mobile_devices d
      where d.user_id = p.user_id
        and d.session_id = nullif(auth.jwt()->>'session_id','')::uuid
        and d.status = 'approved'
    )
$$;

create or replace function public.owner_list_staff_mobile_devices()
returns table(
  id uuid,
  display_name text,
  employee_number text,
  department_name text,
  device_name text,
  platform text,
  status text,
  created_at timestamptz,
  last_seen_at timestamptz,
  reviewed_at timestamptz
)
language plpgsql stable security definer set search_path = public, auth, private
as $$
begin
  if not private.has_hospital_role(array['owner']::text[]) then
    raise exception 'Only the hospital owner can review staff phone approvals.';
  end if;
  return query
    select d.id, p.display_name, e.employee_number, e.department_name,
      d.device_name, d.platform, d.status, d.created_at, d.last_seen_at, d.reviewed_at
    from public.staff_mobile_devices d
    join public.staff_profiles p on p.user_id = d.user_id
    join public.employees e on e.id = d.employee_id
    order by case when d.status = 'pending' then 0 else 1 end, d.created_at desc;
end;
$$;

create or replace function public.owner_review_staff_mobile_device(
  p_device_id uuid,
  p_decision text
) returns jsonb
language plpgsql security definer set search_path = public, auth, private
as $$
declare v_status text;
begin
  if not private.has_hospital_role(array['owner']::text[]) then
    raise exception 'Only the hospital owner can review staff phone approvals.';
  end if;
  if p_decision not in ('approve','reject','revoke') then raise exception 'Invalid phone approval action.'; end if;

  update public.staff_mobile_devices
  set status = case p_decision when 'approve' then 'approved' when 'reject' then 'rejected' else 'revoked' end,
      reviewed_by = auth.uid(), reviewed_at = now()
  where id = p_device_id
    and ((p_decision in ('approve','reject') and status in ('pending','rejected'))
      or (p_decision = 'revoke' and status = 'approved'))
  returning status into v_status;

  if v_status is null then raise exception 'Phone request not found or it is no longer in the expected state.'; end if;
  return jsonb_build_object('status',v_status);
end;
$$;

revoke all on function public.staff_register_mobile_device(text,text,text) from public, anon;
revoke all on function public.staff_mobile_context() from public, anon;
revoke all on function public.owner_list_staff_mobile_devices() from public, anon;
revoke all on function public.owner_review_staff_mobile_device(uuid,text) from public, anon;
grant execute on function public.staff_register_mobile_device(text,text,text) to authenticated;
grant execute on function public.staff_mobile_context() to authenticated;
grant execute on function public.owner_list_staff_mobile_devices() to authenticated;
grant execute on function public.owner_review_staff_mobile_device(uuid,text) to authenticated;
