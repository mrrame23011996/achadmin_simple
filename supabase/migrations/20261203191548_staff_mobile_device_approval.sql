create table if not exists public.staff_mobile_devices (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 device_id text not null check(length(device_id) between 32 and 128),
 device_name text not null default 'Staff phone',
 platform text not null check(platform in ('ios','android','other')),
 status text not null default 'Pending' check(status in ('Pending','Approved','Rejected','Revoked')),
 requested_at timestamptz not null default now(),
 reviewed_at timestamptz,
 reviewed_by uuid references auth.users(id),
 unique(user_id,device_id)
);
create index if not exists staff_mobile_devices_status_idx on public.staff_mobile_devices(status,requested_at desc);
alter table public.staff_mobile_devices enable row level security;
revoke all on public.staff_mobile_devices from anon,authenticated;

create or replace function public.staff_mobile_register_device(p_device_id text,p_device_name text default 'Staff phone',p_platform text default 'other')
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_user uuid:=auth.uid(); v_row public.staff_mobile_devices%rowtype;
begin
 if v_user is null then raise exception 'Sign in before requesting device approval.'; end if;
 if p_device_id is null or length(p_device_id) not between 32 and 128 or p_device_id !~ '^[A-Za-z0-9._-]+$' then raise exception 'Invalid device identifier.'; end if;
 if p_platform not in ('ios','android','other') then raise exception 'Invalid device platform.'; end if;
 if not exists(select 1 from public.staff_profiles p join public.employees e on e.id=p.employee_id where p.user_id=v_user and p.is_active and p.staff_app_role is not null and e.employment_status='active') then raise exception 'This account is not enabled for the Staff App.'; end if;
 insert into public.staff_mobile_devices(user_id,device_id,device_name,platform) values(v_user,p_device_id,left(coalesce(nullif(trim(p_device_name),''),'Staff phone'),80),p_platform)
 on conflict(user_id,device_id) do update set device_name=excluded.device_name,platform=excluded.platform,
 status=case when staff_mobile_devices.status='Rejected' then 'Pending' else staff_mobile_devices.status end,
 requested_at=case when staff_mobile_devices.status='Rejected' then now() else staff_mobile_devices.requested_at end,
 reviewed_at=case when staff_mobile_devices.status='Rejected' then null else staff_mobile_devices.reviewed_at end,
 reviewed_by=case when staff_mobile_devices.status='Rejected' then null else staff_mobile_devices.reviewed_by end
 returning * into v_row;
 return jsonb_build_object('status',v_row.status,'requested_at',v_row.requested_at);
end; $$;

create or replace function public.owner_list_staff_mobile_devices()
returns jsonb language plpgsql stable security definer set search_path=public,auth as $$
begin
 if not private.has_hospital_role(array['owner']::text[]) then raise exception 'Only the hospital owner can review staff phone access.'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',d.id,'user_id',d.user_id,'display_name',p.display_name,'employee_id',p.employee_id,'device_name',d.device_name,'platform',d.platform,'status',d.status,'requested_at',d.requested_at,'reviewed_at',d.reviewed_at) order by case d.status when 'Pending' then 0 when 'Approved' then 1 else 2 end,d.requested_at desc)
 from public.staff_mobile_devices d join public.staff_profiles p on p.user_id=d.user_id where d.status in ('Pending','Approved')),'[]'::jsonb);
end; $$;

create or replace function public.owner_review_staff_mobile_device(p_device_record_id uuid,p_decision text)
returns jsonb language plpgsql security definer set search_path=public,auth as $$
declare v_row public.staff_mobile_devices%rowtype; v_status text;
begin
 if not private.has_hospital_role(array['owner']::text[]) then raise exception 'Only the hospital owner can change staff phone access.'; end if;
 if p_decision not in ('approve','reject','revoke') then raise exception 'Invalid device decision.'; end if;
 select * into v_row from public.staff_mobile_devices where id=p_device_record_id for update;
 if not found then raise exception 'Device request not found.'; end if;
 if p_decision in ('approve','reject') and v_row.status not in ('Pending','Rejected') then raise exception 'Only a pending device request can be reviewed.'; end if;
 if p_decision='revoke' and v_row.status<>'Approved' then raise exception 'Only an approved device can be revoked.'; end if;
 v_status:=case p_decision when 'approve' then 'Approved' when 'reject' then 'Rejected' else 'Revoked' end;
 update public.staff_mobile_devices set status=v_status,reviewed_at=now(),reviewed_by=auth.uid() where id=p_device_record_id;
 return jsonb_build_object('status',v_status);
end; $$;

create or replace function public.staff_mobile_context()
returns table(user_id uuid,employee_id uuid,display_name text,department_name text)
language sql stable security definer set search_path=public,auth as $$
 select p.user_id,p.employee_id,p.display_name,coalesce(e.department_name,'General')
 from public.staff_profiles p join public.employees e on e.id=p.employee_id
 where p.user_id=auth.uid() and p.is_active and p.staff_app_role is not null and e.employment_status='active'
 and exists(select 1 from public.staff_mobile_devices d where d.user_id=p.user_id and d.device_id=coalesce(current_setting('request.headers',true)::json->>'x-ach-device-id','') and d.status='Approved')
$$;

drop policy if exists staff_mobile_geofence_read on public.staff_mobile_attendance_settings;
create policy staff_mobile_geofence_read on public.staff_mobile_attendance_settings for select to authenticated using(exists(select 1 from public.staff_mobile_context()));
create or replace function private.staff_mobile_has_approved_device()
returns boolean language sql stable security definer set search_path=''
as $$
 select exists(select 1 from public.staff_mobile_devices
   where user_id=(select auth.uid())
     and device_id=coalesce(current_setting('request.headers',true)::json->>'x-ach-device-id','')
     and status='Approved');
$$;
revoke all on function private.staff_mobile_has_approved_device() from public,anon;
grant execute on function private.staff_mobile_has_approved_device() to authenticated;

drop policy if exists staff_selfie_upload_own on storage.objects;
create policy staff_selfie_upload_own on storage.objects for insert to authenticated with check(
 bucket_id='staff-attendance-selfies' and (storage.foldername(name))[1]=auth.uid()::text and private.staff_mobile_has_approved_device()
);
revoke all on function public.staff_mobile_register_device(text,text,text) from public,anon;
revoke all on function public.owner_list_staff_mobile_devices() from public,anon;
revoke all on function public.owner_review_staff_mobile_device(uuid,text) from public,anon;
grant execute on function public.staff_mobile_register_device(text,text,text) to authenticated;
grant execute on function public.owner_list_staff_mobile_devices() to authenticated;
grant execute on function public.owner_review_staff_mobile_device(uuid,text) to authenticated;