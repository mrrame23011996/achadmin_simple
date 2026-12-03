create table if not exists public.hospital_info (
  id uuid primary key default gen_random_uuid(),
  hospital_name text not null,
  registration_number text,
  address text,
  phone text,
  email text,
  website text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hospital_wards (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null,
  ward_type text not null,
  floor text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

create table if not exists public.hospital_beds (
  id uuid primary key default gen_random_uuid(),
  ward_id uuid not null references public.hospital_wards(id) on delete restrict,
  bed_number text not null,
  bed_type text not null,
  daily_tariff numeric(12,2) not null default 0,
  is_available boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (ward_id, bed_number)
);

create table if not exists public.hospital_doctors (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  registration_number text,
  specialization text not null,
  qualification text,
  phone text,
  email text,
  consultation_fee numeric(12,2) not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.hospital_services (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  category text not null,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (code)
);

create table if not exists public.hospital_service_tariffs (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.hospital_services(id) on delete cascade,
  tariff_name text not null,
  amount numeric(12,2) not null check (amount >= 0),
  effective_from date not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists hospital_beds_ward_id_idx on public.hospital_beds(ward_id);
create index if not exists hospital_beds_availability_idx on public.hospital_beds(is_active, is_available);
create index if not exists hospital_service_tariffs_service_effective_idx on public.hospital_service_tariffs(service_id, effective_from desc);

alter table public.hospital_info enable row level security;
alter table public.hospital_wards enable row level security;
alter table public.hospital_beds enable row level security;
alter table public.hospital_doctors enable row level security;
alter table public.hospital_services enable row level security;
alter table public.hospital_service_tariffs enable row level security;

do $$
declare
  table_name text;
begin
  foreach table_name in array array[
    'hospital_info','hospital_wards','hospital_beds','hospital_doctors',
    'hospital_services','hospital_service_tariffs'
  ] loop
    execute format(
      'create policy "Owner and admin manage %1$s" on public.%1$s for all to authenticated using (private.has_hospital_role(array[''owner'',''admin'']::text[])) with check (private.has_hospital_role(array[''owner'',''admin'']::text[]))',
      table_name
    );
    execute format('grant select, insert, update, delete on public.%1$I to authenticated', table_name);
  end loop;
end;
$$;
