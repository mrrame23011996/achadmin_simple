create or replace function public.staff_mobile_attendance_status()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
declare c record;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  return (select to_jsonb(x) from (
    select id,attendance_date,status,check_in_at,check_out_at
    from public.attendance_records
    where employee_id=c.employee_id and attendance_date=(now() at time zone 'Asia/Kolkata')::date
    order by created_at desc limit 1
  ) x);
end;
$$;