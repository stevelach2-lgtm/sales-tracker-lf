-- LeafFilter Sales Tracker — customer PII retention
-- APPLY AT MERGE TIME in the Supabase SQL editor (project gktnrjtmuxhnxggqgpny).
-- Do not run this against production before the app that depends on it is deployed.
--
-- This migration does not UPDATE existing lead rows. Historical names, addresses,
-- and phones stay in the table until someone runs
-- scripts/backfill-customer-pii-DO-NOT-RUN.sql on purpose.
--
-- Going forward, a trigger strips customer PII when a lead first becomes sold
-- or not sold. An eligible no-sale may keep customer_phone until the one
-- follow-up text is logged. A second trigger and an hourly sweep clear that
-- phone after the text is sent. Rows that were already closed are left alone.

alter table public.leads add column if not exists phone_hold boolean not null default false;

comment on column public.leads.phone_hold is
  'True only for a no-sale logged after this migration whose phone is still needed for the single follow-up text. Historical rows stay false, so the sweep does not clear them.';

-- No demo, No one home, No show, and a cancelled-before-arrival note are not texted.
create or replace function public.lead_followup_excluded(reason_label text, notes text)
returns boolean
language sql
immutable
set search_path = public
as $$
  select
    coalesce(reason_label, '') ~* 'no[[:space:]-]*demo|no[[:space:]-]*one[[:space:]-]*home|no[[:space:]-]*show'
    or coalesce(notes, '') ~* 'no[[:space:]-]*demo|no[[:space:]-]*one[[:space:]-]*home|no[[:space:]-]*show|cancelled before arrival';
$$;

create or replace function public.leads_wipe_customer_pii()
returns trigger
language plpgsql
set search_path = public
as $$
declare
  reason_label text;
  excluded boolean;
  closing boolean;
begin
  if new.status is null or new.status not in ('sold', 'not_sold') then
    return new;
  end if;

  closing := tg_op = 'INSERT'
    or old.status is null
    or old.status not in ('sold', 'not_sold');

  if not closing then
    -- Already closed. Keep whatever personal info is already stored (history)
    -- and refuse to write it back onto a field this trigger already cleared.
    new.customer_name := case when old.customer_name is null then null else old.customer_name end;
    new.customer_address := case when old.customer_address is null then null else old.customer_address end;
    new.followup_name := case when old.followup_name is null then null else old.followup_name end;
    new.followup_phone := case when old.followup_phone is null then null else old.followup_phone end;
    new.lat := case when old.lat is null then null else old.lat end;
    new.lng := case when old.lng is null then null else old.lng end;
    new.sf_opportunity_name := case when old.sf_opportunity_name is null then null else old.sf_opportunity_name end;

    select label into reason_label
    from public.not_sold_reasons
    where id = new.reason_id;
    excluded := new.status = 'sold'
      or public.lead_followup_excluded(reason_label, new.notes);

    if coalesce(old.phone_hold, false) and (
      excluded
      or exists (
        select 1 from public.followup_touches t
        where t.lead_id = new.id
          and t.step_key is distinct from 'appt_confirm'
      )
    ) then
      new.customer_phone := null;
      new.followup_phone := null;
      new.phone_hold := false;
    elsif coalesce(old.phone_hold, false) = false and old.customer_phone is not null then
      new.customer_phone := old.customer_phone;
      new.phone_hold := false;
    end if;
    return new;
  end if;

  new.customer_name := null;
  new.customer_address := null;
  new.followup_name := null;
  new.followup_phone := null;
  new.lat := null;
  new.lng := null;
  new.sf_opportunity_name := null;

  select label into reason_label
  from public.not_sold_reasons
  where id = new.reason_id;
  excluded := new.status = 'sold'
    or public.lead_followup_excluded(reason_label, new.notes);

  if excluded or new.customer_phone is null or btrim(new.customer_phone) = '' then
    new.customer_phone := null;
    new.phone_hold := false;
  else
    new.phone_hold := true;
  end if;
  return new;
end;
$$;

drop trigger if exists leads_wipe_customer_pii on public.leads;
create trigger leads_wipe_customer_pii
  before insert or update on public.leads
  for each row
  execute function public.leads_wipe_customer_pii();

-- The phone is cleared when the follow-up text is recorded, not when the
-- appointment confirmation is recorded. Only phone_hold rows are touched,
-- so a text logged on an older lead does not erase that lead's history.
create or replace function public.wipe_phone_after_followup_touch()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.step_key is distinct from 'appt_confirm' then
    update public.leads
    set customer_phone = null,
        followup_phone = null,
        phone_hold = false
    where id = new.lead_id
      and phone_hold = true;
  end if;
  return new;
end;
$$;

drop trigger if exists followup_touches_wipe_phone on public.followup_touches;
create trigger followup_touches_wipe_phone
  after insert on public.followup_touches
  for each row
  execute function public.wipe_phone_after_followup_touch();

create or replace function public.sweep_followup_phones()
returns integer
language plpgsql
set search_path = public
as $$
declare
  n integer;
begin
  update public.leads l
  set customer_phone = null,
      followup_phone = null,
      phone_hold = false
  where l.phone_hold = true
    and exists (
      select 1 from public.followup_touches t
      where t.lead_id = l.id
        and t.step_key is distinct from 'appt_confirm'
    );
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke all on function public.lead_followup_excluded(text, text) from public;
revoke all on function public.leads_wipe_customer_pii() from public;
revoke all on function public.wipe_phone_after_followup_touch() from public;
revoke all on function public.sweep_followup_phones() from public;

grant execute on function public.lead_followup_excluded(text, text) to authenticated, service_role;
grant execute on function public.leads_wipe_customer_pii() to authenticated, service_role;
grant execute on function public.wipe_phone_after_followup_touch() to authenticated, service_role;
grant execute on function public.sweep_followup_phones() to service_role;

-- Hourly backup for a text that was saved but whose phone clear did not stick.
-- Skipped when pg_cron is not installed. The insert trigger is the real clear.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if not exists (select 1 from cron.job where jobname = 'sweep-followup-phones') then
      perform cron.schedule(
        'sweep-followup-phones',
        '15 * * * *',
        'select public.sweep_followup_phones()'
      );
    end if;
  end if;
end $$;
