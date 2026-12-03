-- Add a case-insensitive username to the existing staff profile.
-- Existing accounts remain valid and keep their current email-based login.
alter table public.staff_profiles
  add column if not exists username text;

create unique index if not exists staff_profiles_username_lower_key
  on public.staff_profiles (lower(username))
  where username is not null;

alter table public.staff_profiles
  add constraint staff_profiles_username_format_check
  check (
    username is null
    or username ~ '^[a-z0-9][a-z0-9._-]{2,29}$'
  );
