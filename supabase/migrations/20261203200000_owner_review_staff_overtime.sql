-- Owner / HR overtime decision workflow. Reuses staff_overtime_requests created by the staff app workflow migration.
create or replace function public.owner_review_staff_overtime(p_request_id uuid,p_status text)
returns void language plpgsql security definer set search_path=public,auth,private
as $$
begin
  if not private.has_hospital_role(array['owner','admin','hr']::text[]) then
    raise exception 'Only the owner, admin or HR can review overtime requests.';
  end if;
  if p_status not in ('Approved','Declined') then
    raise exception 'Overtime decision must be Approved or Declined.';
  end if;
  update public.staff_overtime_requests
    set status=p_status,reviewed_by=auth.uid(),reviewed_at=now(),updated_at=now()
    where id=p_request_id and status='Pending';
  if not found then raise exception 'This overtime request is no longer pending or does not exist.'; end if;
end;
$$;
revoke all on function public.owner_review_staff_overtime(uuid,text) from public;
grant execute on function public.owner_review_staff_overtime(uuid,text) to authenticated;
