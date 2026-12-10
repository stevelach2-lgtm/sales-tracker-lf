-- NOT APPLIED. Run this in the Supabase SQL editor before the app change is merged.
-- Adds the favorite-team field, the second mockup image path, and the night-mockup on/off switch.
-- Does not change commission, pricing, or any existing row's money fields.
-- Safe to run more than once.

alter table public.leads
  add column if not exists favorite_team text,
  add column if not exists mockup_team_after_path text;

comment on column public.leads.favorite_team is
  'Favorite sports team for a second night mockup. Null means no team was given.';
comment on column public.leads.mockup_team_after_path is
  'Private mockups-bucket path of the team-color night image. Null when there is no team image.';

alter table public.app_settings
  add column if not exists mockups_enabled boolean default true;

comment on column public.app_settings.mockups_enabled is
  'Night mockups switch. True shows Night mockup and allows a new image. False hides it and does not generate or text one. Default on.';

grant select, insert, update, delete on table public.leads to authenticated;
grant select, insert, update, delete on table public.app_settings to authenticated;
