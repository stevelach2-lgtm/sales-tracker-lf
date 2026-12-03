-- LeafFilter Sales Tracker — invite signup and per-rep home address
-- Apply once in the Supabase SQL editor (project gktnrjtmuxhnxggqgpny).
-- Does not change Auth dashboard settings.
-- Does not update, copy, or delete any existing row.
-- Steve's saved mileage address stays on his mileage_settings row.
--
-- 1. New mileage rows no longer receive a built-in home address.
--    A rep with no saved address gets a blank field in the app.
-- 2. A new auth user is rejected unless the invite signup route marked
--    the account. That route sets app_metadata.invite_accepted = true
--    after it checks the invite code. Creating a user from the
--    Supabase dashboard will fail the same way until you use the app.
--    Existing accounts are not inserted again, so sign-in is unchanged.

alter table public.mileage_settings
  alter column home_address drop not null;

alter table public.mileage_settings
  alter column home_address drop default;

alter table public.mileage_settings
  drop constraint if exists mileage_settings_home_present;

comment on column public.mileage_settings.home_address is
  'This rep''s mileage start and end address. Null until they save one. Never copied from another rep.';

-- The invite flag is written after the insert, in the same transaction.
-- A deferred trigger reads the row at commit time.
create or replace function public.enforce_invite_signup()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
declare
  meta jsonb;
begin
  select u.raw_app_meta_data into meta
  from auth.users u
  where u.id = new.id;
  if coalesce(meta ->> 'invite_accepted', '') is distinct from 'true' then
    raise exception 'Sign up requires an invite code'
      using errcode = '42501';
  end if;
  return null;
end;
$$;

revoke all on function public.enforce_invite_signup() from public;
revoke all on function public.enforce_invite_signup() from anon, authenticated;

do $$
begin
  if exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    grant execute on function public.enforce_invite_signup() to supabase_auth_admin;
  end if;
end $$;

drop trigger if exists enforce_invite_signup on auth.users;
create constraint trigger enforce_invite_signup
  after insert on auth.users
  deferrable initially deferred
  for each row
  execute procedure public.enforce_invite_signup();
