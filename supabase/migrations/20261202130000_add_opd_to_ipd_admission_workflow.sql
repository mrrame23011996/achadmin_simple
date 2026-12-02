create or replace function public.admit_existing_opd_patient(
  p_patient_id uuid,
  p_opd_visit_id uuid,
  p_admission_date date,
  p_admission_time time,
  p_referring_doctor text,
  p_ward_name text,
  p_bed_number text,
  p_attender_name text,
  p_attender_relation text,
  p_attender_mobile text,
  p_attender_address text
)
returns jsonb
language plpgsql
set search_path = ''
as $function$
declare
  v_user uuid := auth.uid();
  v_patient public.patients%rowtype;
  v_visit public.opd_visits%rowtype;
  v_admission public.admissions%rowtype;
  v_ward_id uuid;
  v_bed_id uuid;
  v_ip_number text;
  v_admitted_at timestamptz;
begin
  if v_user is null or not private.has_hospital_role(array['owner','admin','reception','clinical']) then
    raise exception 'Not authorized to admit OPD patients' using errcode = '42501';
  end if;

  if p_patient_id is null or p_opd_visit_id is null
     or p_admission_date is null or p_admission_time is null
     or nullif(trim(coalesce(p_attender_name,'')),'') is null
     or nullif(trim(coalesce(p_attender_relation,'')),'') is null
     or nullif(trim(coalesce(p_attender_mobile,'')),'') is null
     or nullif(trim(coalesce(p_attender_address,'')),'') is null then
    raise exception 'Patient, OPD visit, admission date/time and attender details are required'
      using errcode = '22023';
  end if;

  select * into v_patient from public.patients where id=p_patient_id;
  if not found then
    raise exception 'Patient not found' using errcode = 'P0002';
  end if;

  select * into v_visit from public.opd_visits
  where id=p_opd_visit_id and patient_id=p_patient_id;
  if not found then
    raise exception 'OPD visit does not belong to this patient' using errcode = '23514';
  end if;

  if exists (select 1 from public.admissions where patient_id=p_patient_id and status='admitted') then
    raise exception 'Patient already has an active IPD admission' using errcode = '23505';
  end if;

  if nullif(trim(coalesce(p_ward_name,'')),'') is not null then
    select id into v_ward_id from public.wards
    where lower(name)=lower(trim(p_ward_name)) and is_active=true
    limit 1;
    if v_ward_id is null then
      raise exception 'Selected ward was not found or is inactive' using errcode = '23514';
    end if;
  end if;

  if nullif(trim(coalesce(p_bed_number,'')),'') is not null then
    if v_ward_id is null then
      raise exception 'Select a valid ward before selecting a bed' using errcode = '23514';
    end if;
    select id into v_bed_id from public.beds
    where ward_id=v_ward_id and lower(bed_number)=lower(trim(p_bed_number))
      and status='available'
    for update;
    if v_bed_id is null then
      raise exception 'Selected bed is not available in this ward' using errcode = '23514';
    end if;
  end if;

  v_ip_number := 'IPD-' || to_char(current_date,'YYYY') || '-' ||
    lpad(nextval('public.ipd_number_seq')::text,6,'0');
  v_admitted_at := (p_admission_date + p_admission_time) at time zone 'Asia/Kolkata';

  insert into public.admissions(
    ip_number,patient_id,opd_visit_id,admission_source,admitted_at,
    referring_doctor,ward_id,ward_name,bed_id,bed_number,
    attender_name,attender_relation,attender_mobile,attender_address,
    status,created_by
  ) values (
    v_ip_number,p_patient_id,p_opd_visit_id,'OPD',v_admitted_at,
    nullif(trim(coalesce(p_referring_doctor,'')),''),
    v_ward_id,nullif(trim(coalesce(p_ward_name,'')),''),
    v_bed_id,nullif(trim(coalesce(p_bed_number,'')),''),
    trim(p_attender_name),trim(p_attender_relation),trim(p_attender_mobile),
    trim(p_attender_address),'admitted',v_user
  ) returning * into v_admission;

  if v_bed_id is not null then
    update public.beds set status='occupied',updated_at=now() where id=v_bed_id;
  end if;

  return jsonb_build_object(
    'admission_id',v_admission.id,'ip_number',v_admission.ip_number,
    'patient_id',v_patient.id,'patient_number',v_patient.patient_number,
    'opd_visit_id',v_visit.id,'opd_number',v_visit.opd_number,
    'full_name',v_patient.full_name,'status',v_admission.status,
    'admitted_at',v_admission.admitted_at,'ward_name',v_admission.ward_name,
    'bed_number',v_admission.bed_number
  );
end;
$function$;

revoke all on function public.admit_existing_opd_patient(uuid,uuid,date,time,text,text,text,text,text,text,text) from public, anon;
grant execute on function public.admit_existing_opd_patient(uuid,uuid,date,time,text,text,text,text,text,text,text) to authenticated, service_role;
