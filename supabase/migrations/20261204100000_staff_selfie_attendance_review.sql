-- Biometric failure fallback: selfie requests remain pending until owner review.
create table if not exists public.staff_selfie_attendance_requests (
  id uuid primary key default gen_random_uuid(),
  staff_user_id uuid not null references auth.users(id),
  employee_id uuid not null references public.employees(id),
  staff_name text not null,
  action text not null check (action in ('check_in','check_out')),
  selfie_path text not null unique,
  latitude double precision not null,
  longitude double precision not null,
  accuracy_meters double precision not null check (accuracy_meters between 0 and 100),
  distance_meters double precision not null check (distance_meters >= 0),
  requested_at timestamptz not null default now(),
  status text not null default 'Pending' check (status in ('Pending','Approved','Rejected')),
  reviewed_by uuid references auth.users(id),
  reviewed_at timestamptz,
  rejection_reason text
);
create index if not exists staff_selfie_attendance_pending_idx
  on public.staff_selfie_attendance_requests(status, requested_at desc);
create index if not exists staff_selfie_attendance_employee_idx
  on public.staff_selfie_attendance_requests(employee_id, requested_at desc);
create unique index if not exists staff_selfie_attendance_one_pending_action_idx
  on public.staff_selfie_attendance_requests(employee_id, action)
  where status = 'Pending';
alter table public.staff_selfie_attendance_requests enable row level security;
drop policy if exists staff_selfie_attendance_owner_read on public.staff_selfie_attendance_requests;
create policy staff_selfie_attendance_owner_read on public.staff_selfie_attendance_requests
for select to authenticated using (private.has_hospital_role(array['owner']::text[]));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('staff-attendance-selfies','staff-attendance-selfies',false,5242880,array['image/jpeg'])
on conflict (id) do update set public=false,file_size_limit=5242880,allowed_mime_types=array['image/jpeg'];

drop policy if exists staff_selfie_upload_own on storage.objects;
create policy staff_selfie_upload_own on storage.objects
for insert to authenticated with check (
  bucket_id='staff-attendance-selfies'
  and (storage.foldername(name))[1]=auth.uid()::text
  and exists (select 1 from public.staff_profiles p where p.user_id=auth.uid()
    and p.is_active and p.mobile_access_approved and p.employee_id is not null)
);
drop policy if exists staff_selfie_owner_read on storage.objects;
create policy staff_selfie_owner_read on storage.objects
for select to authenticated using (
  bucket_id='staff-attendance-selfies'
  and private.has_hospital_role(array['owner']::text[])
);

create or replace function public.staff_mobile_submit_selfie_attendance(
  p_action text,p_latitude double precision,p_longitude double precision,
  p_accuracy_meters double precision,p_selfie_path text
) returns uuid language plpgsql security definer set search_path=public,auth
as $$
declare c record; s public.staff_mobile_attendance_settings%rowtype;
  v_distance double precision; v_id uuid; v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_record public.attendance_records%rowtype;
begin
  if p_action not in ('check_in','check_out') then raise exception 'Invalid attendance action.'; end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 or p_accuracy_meters is null
    or p_accuracy_meters < 0 or p_accuracy_meters > 100 then
    raise exception 'A valid, accurate live GPS location is required (100m accuracy or better).';
  end if;
  if p_selfie_path is null or p_selfie_path !~ ('^'||auth.uid()::text||'/[0-9]+[.]jpg$') then
    raise exception 'Invalid selfie upload path.';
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
  perform pg_advisory_xact_lock(hashtext(c.employee_id::text || v_today::text));
  select * into v_record from public.attendance_records
    where employee_id=c.employee_id and attendance_date=v_today
    order by created_at desc limit 1 for update;
  if p_action='check_in' and found and v_record.check_in_at is not null then
    raise exception 'You already have a check-in recorded today.';
  end if;
  if p_action='check_out' and (not found or v_record.check_in_at is null or v_record.check_out_at is not null) then
    raise exception 'A valid check-in is required before requesting check-out.';
  end if;
  insert into public.staff_selfie_attendance_requests(
    staff_user_id,employee_id,staff_name,action,selfie_path,latitude,longitude,
    accuracy_meters,distance_meters
  ) values(auth.uid(),c.employee_id,c.display_name,p_action,p_selfie_path,
    p_latitude,p_longitude,p_accuracy_meters,v_distance)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.staff_mobile_my_selfie_attendance_requests()
returns jsonb language plpgsql stable security definer set search_path=public,auth
as $$
begin
  if not exists(select 1 from public.staff_mobile_context()) then
    raise exception 'Mobile access is not approved or employee profile is not linked.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object(
    'id',r.id,'action',r.action,'status',r.status,'requested_at',r.requested_at,
    'rejection_reason',r.rejection_reason
  ) order by r.requested_at desc) from (
    select * from public.staff_selfie_attendance_requests
    where staff_user_id=auth.uid() order by requested_at desc limit 10
  ) r),'[]'::jsonb);
end;
$$;

create or replace function public.owner_review_staff_selfie_attendance(
  p_request_id uuid,p_decision text,p_rejection_reason text default null
) returns jsonb language plpgsql security definer set search_path=public,auth
as $$
declare r public.staff_selfie_attendance_requests%rowtype;
  v_record public.attendance_records%rowtype; v_day date;
begin
  if not private.has_hospital_role(array['owner']::text[]) then
    raise exception 'Only the hospital owner can review selfie attendance.';
  end if;
  if p_decision not in ('approve','reject') then raise exception 'Choose approve or reject.'; end if;
  select * into r from public.staff_selfie_attendance_requests where id=p_request_id for update;
  if not found or r.status <> 'Pending' then raise exception 'This selfie request is no longer pending.'; end if;
  if p_decision='reject' then
    update public.staff_selfie_attendance_requests set status='Rejected',reviewed_by=auth.uid(),
      reviewed_at=now(),rejection_reason=nullif(left(trim(coalesce(p_rejection_reason,'')),500),'')
    where id=r.id;
    return jsonb_build_object('status','Rejected');
  end if;
  v_day := (r.requested_at at time zone 'Asia/Kolkata')::date;
  perform pg_advisory_xact_lock(hashtext(r.employee_id::text || v_day::text));
  select * into v_record from public.attendance_records
    where employee_id=r.employee_id and attendance_date=v_day
    order by created_at desc limit 1 for update;
  if r.action='check_in' then
    if found and v_record.check_in_at is not null then raise exception 'An attendance check-in already exists for this date.'; end if;
    if found then
      update public.attendance_records set check_in_at=r.requested_at,
        check_in_latitude=r.latitude,check_in_longitude=r.longitude,
        check_in_accuracy_meters=r.accuracy_meters,attendance_source='selfie_approved',
        status='Present',marked_by=r.staff_user_id,updated_at=now()
      where id=v_record.id;
    else
      insert into public.attendance_records(employee_id,attendance_date,status,marked_by,
        check_in_at,check_in_latitude,check_in_longitude,check_in_accuracy_meters,attendance_source)
      values(r.employee_id,v_day,'Present',r.staff_user_id,r.requested_at,r.latitude,
        r.longitude,r.accuracy_meters,'selfie_approved');
    end if;
  else
    if not found or v_record.check_in_at is null or v_record.check_out_at is not null then
      raise exception 'A valid check-in is required before approving this check-out.';
    end if;
    update public.attendance_records set check_out_at=r.requested_at,
      check_out_latitude=r.latitude,check_out_longitude=r.longitude,
      check_out_accuracy_meters=r.accuracy_meters,updated_at=now()
    where id=v_record.id;
  end if;
  update public.staff_selfie_attendance_requests set status='Approved',
    reviewed_by=auth.uid(),reviewed_at=now(),rejection_reason=null where id=r.id;
  return jsonb_build_object('status','Approved','attendance_date',v_day);
end;
$$;

revoke all on function public.staff_mobile_submit_selfie_attendance(text,double precision,double precision,double precision,text) from public;
revoke all on function public.staff_mobile_my_selfie_attendance_requests() from public;
revoke all on function public.owner_review_staff_selfie_attendance(uuid,text,text) from public;
grant execute on function public.staff_mobile_submit_selfie_attendance(text,double precision,double precision,double precision,text) to authenticated;
grant execute on function public.staff_mobile_my_selfie_attendance_requests() to authenticated;
grant execute on function public.owner_review_staff_selfie_attendance(uuid,text,text) to authenticated;

drop policy if exists staff_selfie_delete_own on storage.objects;
create policy staff_selfie_delete_own on storage.objects
for delete to authenticated using (
  bucket_id='staff-attendance-selfies'
  and (storage.foldername(name))[1]=auth.uid()::text
);
