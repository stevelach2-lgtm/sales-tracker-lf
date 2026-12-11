-- NOT APPLIED. Run this in the Supabase SQL editor for project gktnrjtmuxhnxggqgpny
-- before the self-gen pay change is used.
-- Adds a yes/no flag for leads the rep generated. Safe to run more than once.
-- Does not change any stored commission amount. The app adds 15% of
-- (sold price − $500 admin fee) when it shows pay for a sold self-gen lead.

alter table public.leads
  add column if not exists self_gen boolean not null default false;

update public.leads
  set self_gen = true
  where lead_type = 'self_gen'
    and self_gen is not true;

comment on column public.leads.self_gen is
  'True when this rep generated the lead. A sold self-gen lead adds 15% of the sold price minus the $500 admin fee on top of regular commission.';

grant select, insert, update, delete on table public.leads to authenticated;
