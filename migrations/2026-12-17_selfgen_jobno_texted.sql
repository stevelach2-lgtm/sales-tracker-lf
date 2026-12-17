-- Applied on project gktnrjtmuxhnxggqgpny. Kept here so the repo matches production.
-- Safe to run again: ADD COLUMN IF NOT EXISTS changes nothing the second time.
-- Adds the timestamp for when the rep texted that job number to the manager.
-- Null means not texted yet. Safe to run more than once.
-- Does not change stored commission. The app keeps the 15% self-gen bonus
-- out of Commission Due until this is set and the job has an install date.
-- Existing leads row level security still applies. This adds no policy.

alter table public.leads
  add column if not exists selfgen_jobno_texted_at timestamptz;

comment on column public.leads.selfgen_jobno_texted_at is
  'When the rep marked a sold self-generated job as having texted the job number to the manager. Null until then. The 15% self-gen bonus counts on Commission Due only after this is set and install_date is set.';
