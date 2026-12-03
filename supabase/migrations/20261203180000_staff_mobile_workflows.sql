-- Staff mobile workflows: attendance geofence, secure self-service requests and overtime.
-- Existing employee, leave, supply and escalation records are reused.
create table if not exists public.staff_mobile_attendance_settings (
  id boolean primary key default true check (id = true),
  center_latitude double precision,
  center_longitude double precision,
  radius_meters integer not null default 100 check (radius_meters between 25 and 1000),
  enabled boolean not null default false,
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  check ((center_latitude is null and center_longitude is null) or
         (center_latitude between -90 and 90 and center_longitude between -180 and 180))
);
insert into public.staff_mobile_attendance_settings(id) values (true) on conflict (id) do nothing;
alter table public.staff_mobile_attendance_settings enable row level security;
drop policy if exists staff_mobile_geofence_read on public.staff_mobile_attendance_settings;
create policy staff_mobile_geofence_read on public.staff_mobile_attendance_settings
for select to authenticated using (
  exists (select 1 from public.staff_profiles p where p.user_id = auth.uid()
    and p.is_active and p.mobile_access_approved)
);
drop policy if exists staff_mobile_geofence_owner_update on public.staff_mobile_attendance_settings;
create policy staff_mobile_geofence_owner_update on public.staff_mobile_attendance_settings
for update to authenticated using (private.has_hospital_role(array['owner']::text[]))
with check (private.has_hospital_role(array['owner']::text[]));

alter table public.attendance_records
  add column if not exists check_in_at timestamptz,
  add column if not exists check_out_at timestamptz,
  add column if not exists check_in_latitude double precision,
  add column if not exists check_in_longitude double precision,
  add column if not exists check_in_accuracy_meters double precision,
  add column if not exists check_out_latitude double precision,
  add column if not exists check_out_longitude double precision,
  add column if not exists check_out_accuracy_meters double precision,
  add column if not exists attendance_source text not null default 'owner';

create table if not exists public.staff_overtime_requests (
  id uuid primary key default gen_random_uuid(),
  employee_id uuid not null references public.employees(id),
  overtime_date date not null,
  start_time time not null,
  end_time time not null,
  reason text not null,
  status text not null default 'Pending' check (status in ('Pending','Approved','Declined')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (end_time <> start_time)
);
create index if not exists staff_overtime_employee_created_idx
  on public.staff_overtime_requests(employee_id, created_at desc);
alter table public.staff_overtime_requests enable row level security;

create or replace function public.staff_mobile_context()
returns table(user_id uuid, employee_id uuid, display_name text, department_name text)
language sql stable security definer set search_path = public, auth
as $$
  select p.user_id, p.employee_id, p.display_name, coalesce(e.department_name, 'General')
  from public.staff_profiles p
  left join public.employees e on e.id = p.employee_id
  where p.user_id = auth.uid() and p.is_active and p.mobile_access_approved
    and p.employee_id is not null and (e.id is null or e.employment_status = 'active')
$$;

create or replace function public.staff_mobile_geofence()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
declare s public.staff_mobile_attendance_settings%rowtype;
begin
  if not exists (select 1 from public.staff_mobile_context()) then
    raise exception 'Mobile access is not approved or this account is not linked to an active employee.';
  end if;
  select * into s from public.staff_mobile_attendance_settings where id = true;
  return jsonb_build_object('enabled', coalesce(s.enabled,false),
    'latitude',s.center_latitude,'longitude',s.center_longitude,
    'radius_meters',s.radius_meters);
end;
$$;

create or replace function public.owner_set_staff_mobile_geofence(
  p_latitude double precision, p_longitude double precision, p_radius_meters integer default 100
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  if not private.has_hospital_role(array['owner']::text[]) then
    raise exception 'Only the hospital owner can configure attendance location.';
  end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 or p_radius_meters not between 25 and 1000 then
    raise exception 'Valid GPS coordinates and a radius between 25 and 1000 metres are required.';
  end if;
  insert into public.staff_mobile_attendance_settings(id,center_latitude,center_longitude,radius_meters,enabled,updated_by,updated_at)
  values(true,p_latitude,p_longitude,p_radius_meters,true,auth.uid(),now())
  on conflict(id) do update set center_latitude=excluded.center_latitude,
    center_longitude=excluded.center_longitude,radius_meters=excluded.radius_meters,
    enabled=true,updated_by=auth.uid(),updated_at=now();
  return jsonb_build_object('enabled',true,'radius_meters',p_radius_meters);
end;
$$;

create or replace function public.staff_mobile_mark_attendance(
  p_action text, p_latitude double precision, p_longitude double precision, p_accuracy_meters double precision
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
declare c record; s public.staff_mobile_attendance_settings%rowtype;
  v_distance double precision; v_record public.attendance_records%rowtype; v_now timestamptz := now();
begin
  if p_action not in ('check_in','check_out') then raise exception 'Invalid attendance action.'; end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 or p_accuracy_meters is null
    or p_accuracy_meters < 0 or p_accuracy_meters > 100 then
    raise exception 'A valid, accurate live GPS location is required (accuracy must be 100m or better).';
  end if;
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  select * into s from public.staff_mobile_attendance_settings where id=true;
  if not coalesce(s.enabled,false) or s.center_latitude is null then
    raise exception 'Hospital attendance location has not been configured by the owner yet.';
  end if;
  v_distance := 6371000 * 2 * asin(sqrt(
    power(sin(radians(p_latitude-s.center_latitude)/2),2) +
    cos(radians(s.center_latitude))*cos(radians(p_latitude))*
    power(sin(radians(p_longitude-s.center_longitude)/2),2)
  ));
  if v_distance > s.radius_meters then
    raise exception 'You are outside the hospital attendance area (%.0f metres away; limit % metres).',v_distance,s.radius_meters;
  end if;
  perform pg_advisory_xact_lock(hashtext(c.employee_id::text || current_date::text));
  select * into v_record from public.attendance_records
    where employee_id=c.employee_id and attendance_date=(v_now at time zone 'Asia/Kolkata')::date
    order by created_at desc limit 1 for update;
  if p_action='check_in' then
    if found and v_record.check_in_at is not null then raise exception 'You have already checked in today.'; end if;
    if found then
      update public.attendance_records set check_in_at=v_now,check_in_latitude=p_latitude,
        check_in_longitude=p_longitude,check_in_accuracy_meters=p_accuracy_meters,
        attendance_source='staff_mobile',status='Present',marked_by=auth.uid(),updated_at=v_now
      where id=v_record.id returning * into v_record;
    else
      insert into public.attendance_records(employee_id,attendance_date,status,marked_by,
        check_in_at,check_in_latitude,check_in_longitude,check_in_accuracy_meters,attendance_source)
      values(c.employee_id,(v_now at time zone 'Asia/Kolkata')::date,'Present',auth.uid(),
        v_now,p_latitude,p_longitude,p_accuracy_meters,'staff_mobile') returning * into v_record;
    end if;
  else
    if not found or v_record.check_in_at is null then raise exception 'Check in before checking out.'; end if;
    if v_record.check_out_at is not null then raise exception 'You have already checked out today.'; end if;
    update public.attendance_records set check_out_at=v_now,check_out_latitude=p_latitude,
      check_out_longitude=p_longitude,check_out_accuracy_meters=p_accuracy_meters,
      updated_at=v_now where id=v_record.id returning * into v_record;
  end if;
  return jsonb_build_object('id',v_record.id,'check_in_at',v_record.check_in_at,
    'check_out_at',v_record.check_out_at,'distance_meters',round(v_distance::numeric,1));
end;
$$;

create or replace function public.staff_mobile_submit_leave(
  p_leave_type text,p_start_date date,p_end_date date,p_reason text
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare c record; v_id uuid;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  if p_leave_type not in ('Casual','Sick','Earned','Emergency','Other')
    or p_start_date is null or p_end_date < p_start_date
    or p_reason is null or length(trim(p_reason)) < 3 or length(p_reason)>1000 then
    raise exception 'Enter a valid leave type, date range and reason.';
  end if;
  insert into public.leave_requests(employee_id,leave_type,start_date,end_date,reason,status)
  values(c.employee_id,p_leave_type,p_start_date,p_end_date,trim(p_reason),'Pending') returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.staff_mobile_submit_overtime(
  p_overtime_date date,p_start_time time,p_end_time time,p_reason text
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare c record; v_id uuid;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  if p_overtime_date is null or p_start_time is null or p_end_time is null
    or p_start_time=p_end_time or p_reason is null or length(trim(p_reason))<3 or length(p_reason)>1000 then
    raise exception 'Enter a valid overtime date, time range and reason.';
  end if;
  insert into public.staff_overtime_requests(employee_id,overtime_date,start_time,end_time,reason)
  values(c.employee_id,p_overtime_date,p_start_time,p_end_time,trim(p_reason)) returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.staff_mobile_report_problem(
  p_title text,p_description text,p_location text,p_seriousness text
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare c record; v_id uuid;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  if p_title is null or length(trim(p_title))<3 or length(p_title)>120
    or p_description is null or length(trim(p_description))<3 or length(p_description)>2000
    or p_location is null or length(trim(p_location))<2
    or p_seriousness not in ('Critical','High','Medium','Low') then
    raise exception 'Complete the problem title, details, location and priority.';
  end if;
  insert into public.escalations(escalation_number,origin,title,description,department_name,location,
    reported_by_name,reported_by,created_by,due_at,seriousness,status)
  values('MOB-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),
    'Staff report',trim(p_title),trim(p_description),c.department_name,trim(p_location),
    c.display_name,c.employee_id,auth.uid(),now()+interval '1 day',p_seriousness,'Due')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.staff_mobile_submit_supply(
  p_inventory_item_id uuid,p_quantity numeric,p_reason text
) returns uuid language plpgsql security definer set search_path = public, auth
as $$
declare c record; i public.inventory_items%rowtype; v_id uuid;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  if p_quantity is null or p_quantity<=0 or p_reason is null or length(trim(p_reason))<3 or length(p_reason)>1000 then
    raise exception 'Enter a valid quantity and reason.';
  end if;
  select * into i from public.inventory_items where id=p_inventory_item_id;
  if not found then raise exception 'Select a valid supply item.'; end if;
  insert into public.supply_requests(request_number,employee_id,employee_name,department_name,
    inventory_item_id,quantity,reason,status)
  values('SUP-'||to_char(now(),'YYYYMMDD')||'-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,6)),
    c.employee_id,c.display_name,c.department_name,i.id,p_quantity,trim(p_reason),'Pending')
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.staff_mobile_my_requests()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
declare c record;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  return jsonb_build_object(
    'leave',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from
      (select id,leave_type,start_date,end_date,reason,status,created_at from public.leave_requests where employee_id=c.employee_id order by created_at desc limit 30) x),
    'overtime',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from
      (select id,overtime_date,start_time,end_time,reason,status,created_at from public.staff_overtime_requests where employee_id=c.employee_id order by created_at desc limit 30) x),
    'supplies',(select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc),'[]'::jsonb) from
      (select id,request_number,quantity,reason,status,created_at from public.supply_requests where employee_id=c.employee_id order by created_at desc limit 30) x),
    'problems',(select coalesce(jsonb_agg(to_jsonb(x) order by x.reported_at desc),'[]'::jsonb) from
      (select id,escalation_number,title,seriousness,status,reported_at from public.escalations where created_by=auth.uid() order by reported_at desc limit 30) x)
  );
end;
$$;

revoke all on function public.staff_mobile_context() from public;
revoke all on function public.staff_mobile_geofence() from public;
revoke all on function public.owner_set_staff_mobile_geofence(double precision,double precision,integer) from public;
revoke all on function public.staff_mobile_mark_attendance(text,double precision,double precision,double precision) from public;
revoke all on function public.staff_mobile_submit_leave(text,date,date,text) from public;
revoke all on function public.staff_mobile_submit_overtime(date,time,time,text) from public;
revoke all on function public.staff_mobile_report_problem(text,text,text,text) from public;
revoke all on function public.staff_mobile_submit_supply(uuid,numeric,text) from public;
revoke all on function public.staff_mobile_my_requests() from public;
grant execute on function public.staff_mobile_geofence() to authenticated;
grant execute on function public.owner_set_staff_mobile_geofence(double precision,double precision,integer) to authenticated;
grant execute on function public.staff_mobile_mark_attendance(text,double precision,double precision,double precision) to authenticated;
grant execute on function public.staff_mobile_submit_leave(text,date,date,text) to authenticated;
grant execute on function public.staff_mobile_submit_overtime(date,time,time,text) to authenticated;
grant execute on function public.staff_mobile_report_problem(text,text,text,text) to authenticated;
grant execute on function public.staff_mobile_submit_supply(uuid,numeric,text) to authenticated;
grant execute on function public.staff_mobile_my_requests() to authenticated;
