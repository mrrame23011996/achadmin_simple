create table if not exists public.account_expenses (
  id uuid primary key default gen_random_uuid(),
  expense_date date not null default current_date,
  category text not null,
  description text not null,
  amount numeric(12,2) not null check (amount > 0),
  payment_method text not null default 'Cash',
  vendor text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists account_expenses_date_idx on public.account_expenses(expense_date desc);

alter table public.account_expenses enable row level security;

create policy "Owner and admin manage account expenses"
  on public.account_expenses
  for all
  to authenticated
  using (private.has_hospital_role(array['owner','admin']::text[]))
  with check (private.has_hospital_role(array['owner','admin']::text[]));

grant select, insert, update, delete on public.account_expenses to authenticated;
