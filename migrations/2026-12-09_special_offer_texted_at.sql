-- NOT APPLIED. Run this in the Supabase SQL editor for project gktnrjtmuxhnxggqgpny
-- before merging. Idempotent: ADD COLUMN IF NOT EXISTS, and the policy is
-- created only when the table has no owner update policy yet.
--
-- Records the moment a rep taps Text special offer. The sms: link cannot
-- confirm that Messages actually sent, so the tap is the record. Null until
-- then. Undo / clear sets it back to null.
-- Does not change commission, pricing, or any existing row's other fields.

alter table public.leads
  add column if not exists special_offer_texted_at timestamptz;

comment on column public.leads.special_offer_texted_at is
  'When the rep tapped Text special offer on this no-sale. Null until then. Cleared if he undoes a tap that did not send.';

-- Table privileges are not column-specific today, but grant this column
-- explicitly so a rep can read and set it once the column exists.
grant select (special_offer_texted_at), update (special_offer_texted_at)
  on table public.leads to authenticated;

-- Lead policies are per row (auth.uid() = user_id), not per column, so an
-- existing owner update or "for all" policy already lets a rep set this on
-- his own leads. Create the owner update policy only if none is present,
-- with both USING and WITH CHECK so he cannot hand the row to someone else.
do $$
begin
  if not exists (
    select 1
    from pg_policies
    where schemaname = 'public'
      and tablename = 'leads'
      and cmd in ('UPDATE', 'ALL')
      and (
        coalesce(qual, '') ilike '%user_id%'
        or coalesce(with_check, '') ilike '%user_id%'
      )
  ) then
    create policy "Users update own leads"
      on public.leads
      for update
      to authenticated
      using ((select auth.uid()) = user_id)
      with check ((select auth.uid()) = user_id);
  end if;
end $$;
