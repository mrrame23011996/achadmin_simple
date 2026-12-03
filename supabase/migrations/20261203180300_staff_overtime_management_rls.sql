drop policy if exists staff_overtime_management_access on public.staff_overtime_requests;
create policy staff_overtime_management_access on public.staff_overtime_requests
for all to authenticated
using (private.has_hospital_role(array['owner','admin','hr']::text[]))
with check (private.has_hospital_role(array['owner','admin','hr']::text[]));