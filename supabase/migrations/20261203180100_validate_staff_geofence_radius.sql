-- Tighten radius validation for explicit NULL inputs.
-- (Kept as a follow-up migration so the original migration remains auditable.)
create or replace function public.owner_set_staff_mobile_geofence(
  p_latitude double precision, p_longitude double precision, p_radius_meters integer default 100
) returns jsonb language plpgsql security definer set search_path = public, auth
as $$
begin
  if not private.has_hospital_role(array['owner']::text[]) then
    raise exception 'Only the hospital owner can configure attendance location.';
  end if;
  if p_latitude is null or p_longitude is null or p_latitude not between -90 and 90
    or p_longitude not between -180 and 180 or p_radius_meters is null
    or p_radius_meters not between 25 and 1000 then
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