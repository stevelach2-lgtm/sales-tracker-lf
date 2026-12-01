-- Flip Tracker alerts and the private photo bucket.
-- Safe to run more than once. The app does not run this file by itself.

create table if not exists public.flip_push_subscriptions (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth text not null,
  deals_enabled boolean not null default true,
  list_by_enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint flip_push_subscriptions_endpoint_key unique (endpoint)
);

create index if not exists flip_push_subscriptions_user_id_idx
  on public.flip_push_subscriptions (user_id);

create table if not exists public.flip_push_sent (
  id bigint generated always as identity primary key,
  kind text not null,
  dedupe_key text not null,
  sent_at timestamptz not null default now(),
  constraint flip_push_sent_kind_key unique (kind, dedupe_key)
);

create index if not exists flip_push_sent_kind_idx
  on public.flip_push_sent (kind, dedupe_key);

alter table public.flip_push_subscriptions enable row level security;
alter table public.flip_push_sent enable row level security;

revoke all on public.flip_push_subscriptions from anon;
revoke all on public.flip_push_sent from anon, authenticated;

grant select, insert, update, delete on public.flip_push_subscriptions to authenticated;

drop policy if exists "Users manage their own flip alerts" on public.flip_push_subscriptions;
create policy "Users manage their own flip alerts"
  on public.flip_push_subscriptions
  for all
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'flip-photos',
  'flip-photos',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']::text[]
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit;
