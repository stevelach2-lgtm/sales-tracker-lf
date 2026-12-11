-- Idempotent. The bot registers by writing mockup_webhook_url.
-- No new column. Safe if 2026-12-10_own_mockup_bot.sql already ran.
-- Does not delete or overwrite any saved row.

alter table public.app_settings
  add column if not exists mockup_webhook_url text,
  add column if not exists mockup_upload_key text,
  add column if not exists mockup_key_hash text;

comment on column public.app_settings.mockup_webhook_url is
  'This rep''s own night-mockup webhook. The bot saves it through /api/mockup-register. Null means not connected. Steve''s shared webhook is not stored here.';

create unique index if not exists app_settings_mockup_key_hash_key
  on public.app_settings (mockup_key_hash)
  where mockup_key_hash is not null;
