-- Keep device records inaccessible through direct table access.
revoke all on public.staff_mobile_devices from public, anon, authenticated;
drop policy if exists staff_mobile_devices_no_direct_access on public.staff_mobile_devices;
create policy staff_mobile_devices_no_direct_access
on public.staff_mobile_devices
for all to anon, authenticated
using (false)
with check (false);

-- staff_mobile_context is used internally by the authenticated staff workflow RPCs.
revoke all on function public.staff_mobile_context() from public, anon;
grant execute on function public.staff_mobile_context() to authenticated;
