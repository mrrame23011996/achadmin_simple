create or replace function public.staff_mobile_attendance_status()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
declare c record;
begin
  select * into c from public.staff_mobile_context();
  if not found then raise exception 'Mobile access is not approved or employee profile is not linked.'; end if;
  return (select coalesce(to_jsonb(x),'{}'::jsonb) from (
    select id,attendance_date,status,check_in_at,check_out_at
    from public.attendance_records where employee_id=c.employee_id
    order by attendance_date desc,created_at desc limit 30
  ) x);
end;
$$;

create or replace function public.staff_mobile_inventory_options()
returns jsonb language plpgsql stable security definer set search_path = public, auth
as $$
begin
  if not exists (select 1 from public.staff_mobile_context()) then
    raise exception 'Mobile access is not approved or employee profile is not linked.';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name,'unit',unit) order by name)
    from public.inventory_items),'[]'::jsonb);
end;
$$;
revoke all on function public.staff_mobile_attendance_status() from public;
revoke all on function public.staff_mobile_inventory_options() from public;
grant execute on function public.staff_mobile_attendance_status() to authenticated;
grant execute on function public.staff_mobile_inventory_options() to authenticated;