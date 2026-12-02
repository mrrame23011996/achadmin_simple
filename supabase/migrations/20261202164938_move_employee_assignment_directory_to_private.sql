create or replace function private.get_active_employee_assignment_directory()
returns table(id uuid, full_name text, job_title text, department_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not private.has_hospital_role(array['owner','admin','facilities','hr','reception','clinical']::text[]) then
    raise exception 'Not authorized to view the employee assignment directory';
  end if;
  return query
    select e.id, e.full_name, e.job_title, coalesce(e.department_name, '')
    from public.employees e
    where e.employment_status = 'active'
    order by e.full_name;
end;
$$;

revoke all on function private.get_active_employee_assignment_directory() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.get_active_employee_assignment_directory() to authenticated;

create or replace function public.get_active_employee_assignment_directory()
returns table(id uuid, full_name text, job_title text, department_name text)
language sql
stable
security invoker
set search_path = ''
as $$
  select * from private.get_active_employee_assignment_directory();
$$;

revoke all on function public.get_active_employee_assignment_directory() from public, anon;
grant execute on function public.get_active_employee_assignment_directory() to authenticated;