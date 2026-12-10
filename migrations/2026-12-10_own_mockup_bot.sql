-- NOT APPLIED. Run this in the Supabase SQL editor before reps other than Steve
-- can save their own mockup bot. Safe to run more than once.
-- Does not change commission, pricing, or any saved sale.

alter table public.app_settings
  add column if not exists mockup_webhook_url text,
  add column if not exists mockup_upload_key text,
  add column if not exists mockup_key_hash text,
  add column if not exists grok_referral_url text;

comment on column public.app_settings.mockup_webhook_url is
  'This rep''s own night-mockup webhook. Null means they have not set one. Steve''s shared webhook is not stored here.';
comment on column public.app_settings.mockup_upload_key is
  'This rep''s own upload key, readable only on their settings row. Never another rep''s key.';
comment on column public.app_settings.mockup_key_hash is
  'SHA-256 hex of mockup_upload_key. Used to recognize the key without listing every key.';
comment on column public.app_settings.grok_referral_url is
  'Steve''s Grok signup link. Only his row is edited. Other reps receive it from the app, not by reading his row.';

create unique index if not exists app_settings_mockup_key_hash_key
  on public.app_settings (mockup_key_hash)
  where mockup_key_hash is not null;

alter table public.app_settings enable row level security;

drop policy if exists "Users can manage their own settings" on public.app_settings;
create policy "Users can manage their own settings"
  on public.app_settings
  for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

grant select, insert, update, delete on table public.app_settings to authenticated;
