-- ============================================================
-- LeafFilter Sales Tracker — Supabase Setup
-- Run this entire script in your Supabase SQL Editor
-- Supabase Dashboard → SQL Editor → New query → Paste → Run
-- ============================================================

-- 0. USER PROFILES TABLE
create table if not exists public.profiles (
  id          uuid        primary key references auth.users(id) on delete cascade,
  first_name  text,
  last_name   text,
  full_name   text,
  phone       text,
  office      text,
  created_at  timestamptz default now(),
  updated_at  timestamptz default now()
);

-- Enable RLS on profiles
alter table public.profiles enable row level security;

-- Profiles policy: users can only read/write their own row
do $$ begin
  if not exists (
    select 1 from pg_policies where tablename = 'profiles' and policyname = 'Users manage own profile'
  ) then
    create policy "Users manage own profile"
      on public.profiles
      for all
      using (auth.uid() = id)
      with check (auth.uid() = id);
  end if;
end $$;

-- 1. NOT SOLD REASONS TABLE
create table if not exists public.not_sold_reasons (
  id          uuid primary key default gen_random_uuid(),
  label       text not null,
  sort_order  int  not null default 0,
  created_at  timestamptz default now()
);

-- 2. LEADS TABLE (full schema)
create table if not exists public.leads (
  id                uuid        primary key default gen_random_uuid(),
  user_id           uuid        not null default auth.uid() references auth.users(id),
  created_at        timestamptz default now(),
  status            text        not null check (status in ('sold', 'not_sold', 'pending')),
  sale_amount       numeric(10,2),
  reason_id         uuid        references public.not_sold_reasons(id) on delete set null,
  notes             text,
  sale_type         text        check (sale_type in ('single','combo')),
  lead_type         text        check (lead_type in ('company','rehash','self_gen')),
  job_number        text,
  sales_date        date,
  install_date      date,
  commission_amount numeric(10,2),
  commission_paid   boolean     default false,
  is_cancelled      boolean     default false,
  is_btd            boolean     default false,
  followup_name     text,
  followup_phone    text,
  followup_date     date,
  followup_done     boolean     default false,
  retail_percentage numeric(10,2),
  commission_percentage numeric(10,2)
);

-- 3. MIGRATION: add missing columns to existing leads table (safe to re-run)
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='sale_type') then
    alter table public.leads add column sale_type text check (sale_type in ('single','combo'));
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='lead_type') then
    alter table public.leads add column lead_type text check (lead_type in ('company','rehash','self_gen'));
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='job_number') then
    alter table public.leads add column job_number text;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='sales_date') then
    alter table public.leads add column sales_date date;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='install_date') then
    alter table public.leads add column install_date date;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='commission_amount') then
    alter table public.leads add column commission_amount numeric(10,2);
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='commission_paid') then
    alter table public.leads add column commission_paid boolean default false;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='is_cancelled') then
    alter table public.leads add column is_cancelled boolean default false;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='is_btd') then
    alter table public.leads add column is_btd boolean default false;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='followup_name') then
    alter table public.leads add column followup_name text;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='followup_phone') then
    alter table public.leads add column followup_phone text;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='followup_date') then
    alter table public.leads add column followup_date date;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='followup_done') then
    alter table public.leads add column followup_done boolean default false;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='retail_percentage') then
    alter table public.leads add column retail_percentage numeric(10,2);
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='commission_percentage') then
    alter table public.leads add column commission_percentage numeric(10,2);
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='product') then
    alter table public.leads add column product text default 'leaffilter' check (product in ('leaffilter','roofline'));
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='pay_push_weeks') then
    alter table public.leads add column pay_push_weeks integer not null default 0;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='appointment_at') then
    alter table public.leads add column appointment_at timestamptz;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='sf_opportunity_name') then
    alter table public.leads add column sf_opportunity_name text;
  end if;
end $$;

-- Pending appointments (pre-entered visits). Safe to re-run; already applied on production.
alter table public.leads drop constraint if exists leads_status_check;
alter table public.leads add constraint leads_status_check check (status in ('sold', 'not_sold', 'pending'));
alter table public.leads add column if not exists appointment_at timestamptz, add column if not exists sf_opportunity_name text;


-- 4. BACKFILL: set sales_date = created_at date for ALL leads missing a sales_date
-- (run this once after adding the column so old data is not orphaned)
-- NOTE: After this runs, edit old leads in the History tab to set their correct dates.
-- Pending appointments have no sales date on purpose. Do not backfill them,
-- or they start counting as dashboard appointments before they are quoted.
update public.leads
set    sales_date = created_at::date
where  sales_date is null
  and  status <> 'pending';

-- 5. INDEXES for fast queries
create index if not exists leads_created_at_idx  on public.leads (created_at desc);
create index if not exists leads_status_idx       on public.leads (status);
create index if not exists leads_sales_date_idx   on public.leads (sales_date desc);  -- key index for dashboard
create index if not exists leads_pending_appt_idx on public.leads (user_id, appointment_at) where status = 'pending';

-- 5b. ROW LEVEL SECURITY — isolate each user's data
alter table public.leads enable row level security;

-- Drop old policies if they exist, then recreate cleanly
do $$ begin
  drop policy if exists "Users see own leads"   on public.leads;
  drop policy if exists "Users insert own leads" on public.leads;
  drop policy if exists "Users update own leads" on public.leads;
  drop policy if exists "Users delete own leads" on public.leads;
end $$;

create policy "Users see own leads"
  on public.leads for select
  using (auth.uid() = user_id);

create policy "Users insert own leads"
  on public.leads for insert
  with check (auth.uid() = user_id);

create policy "Users update own leads"
  on public.leads for update
  using (auth.uid() = user_id);

create policy "Users delete own leads"
  on public.leads for delete
  using (auth.uid() = user_id);

-- Also ensure not_sold_reasons is readable by all authenticated users (shared table)
alter table public.not_sold_reasons enable row level security;

do $$ begin
  drop policy if exists "Authenticated users read reasons" on public.not_sold_reasons;
end $$;

create policy "Authenticated users read reasons"
  on public.not_sold_reasons for select
  using (auth.role() = 'authenticated');

-- 6. SEED DEFAULT "NOT SOLD" REASONS
-- MIGRATION: Deduplicate reasons and add unique constraint safely
do $$ 
declare
    r record;
    survivor uuid;
begin
  if not exists (select 1 from pg_constraint where conname = 'not_sold_reasons_label_key') then
    -- Find groups of identical labels
    for r in (select label, array_agg(id order by created_at asc) as ids from public.not_sold_reasons group by label having count(*) > 1) loop
        survivor := r.ids[1];
        -- Point leads attached to duplicates to the survivor
        update public.leads set reason_id = survivor where reason_id = any(r.ids[2:array_length(r.ids, 1)]);
        -- Delete the duplicates
        delete from public.not_sold_reasons where id = any(r.ids[2:array_length(r.ids, 1)]);
    end loop;
    alter table public.not_sold_reasons add constraint not_sold_reasons_label_key unique (label);
  end if;
end $$;

-- MIGRATIONS: Clean up, merge, and rename reasons
do $$
declare
    old_id uuid;
    new_id uuid;
    r record;
begin
    -- 1. Spouse not present / needs to discuss -> Spouse not home
    select id into old_id from public.not_sold_reasons where label = 'Spouse not present / needs to discuss' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'Spouse not home' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('Spouse not home', 4) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 2. No show / not home -> No one home
    select id into old_id from public.not_sold_reasons where label = 'No show / not home' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'No one home' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('No one home', 10) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 3. Not interested in product -> No demo
    select id into old_id from public.not_sold_reasons where label = 'Not interested in product' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'No demo' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('No demo', 6) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 4. Delete Financing denied / declined
    delete from public.not_sold_reasons where label in ('Financing denied', 'Financing declined');

    -- 5. Rename Wants other quotes -> Shop around
    update public.not_sold_reasons set label = 'Shop around' where label = 'Wants other quotes';
    -- 6. Home not a fit -> No demo
    select id into old_id from public.not_sold_reasons where label = 'Home not a fit' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'No demo' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('No demo', 6) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 7. Already has gutter protection -> No demo
    select id into old_id from public.not_sold_reasons where label = 'Already has gutter protection' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'No demo' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('No demo', 6) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 8. Reschedule / Call back -> No one home
    select id into old_id from public.not_sold_reasons where label = 'Reschedule / Call back' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'No one home' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('No one home', 10) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 9. Price too high -> Too much
    select id into old_id from public.not_sold_reasons where label = 'Price too high' limit 1;
    if found then
        select id into new_id from public.not_sold_reasons where label = 'Too much' limit 1;
        if not found then
            insert into public.not_sold_reasons (label, sort_order) values ('Too much', 1) returning id into new_id;
        end if;
        update public.leads set reason_id = new_id where reason_id = old_id;
        delete from public.not_sold_reasons where id = old_id;
    end if;

    -- 10. Consolidate all variations of 'Too much' (e.g. 'Too Much', 'Too much ')
    select id into new_id from public.not_sold_reasons where label = 'Too much' limit 1;
    if not found then
        insert into public.not_sold_reasons (label, sort_order) values ('Too much', 1) returning id into new_id;
    end if;

    for r in (select id from public.not_sold_reasons where id != new_id and lower(trim(label)) = 'too much') loop
        update public.leads set reason_id = new_id where reason_id = r.id;
        delete from public.not_sold_reasons where id = r.id;
    end loop;

    -- 11. Consolidate variations of 'Shop around'
    select id into new_id from public.not_sold_reasons where label = 'Shop around' limit 1;
    if not found then
        insert into public.not_sold_reasons (label, sort_order) values ('Shop around', 3) returning id into new_id;
    end if;
    for r in (select id from public.not_sold_reasons where id != new_id and lower(trim(label)) = 'shop around') loop
        update public.leads set reason_id = new_id where reason_id = r.id;
        delete from public.not_sold_reasons where id = r.id;
    end loop;

    -- 12. Renter/not owner -> No demo
    select id into new_id from public.not_sold_reasons where label = 'No demo' limit 1;
    if not found then
        insert into public.not_sold_reasons (label, sort_order) values ('No demo', 6) returning id into new_id;
    end if;
    for r in (select id from public.not_sold_reasons where id != new_id and lower(label) like '%rent%' and lower(label) like '%owner%') loop
        update public.leads set reason_id = new_id where reason_id = r.id;
        delete from public.not_sold_reasons where id = r.id;
    end loop;

    -- 13. Needs to think about it -> Think about
    select id into new_id from public.not_sold_reasons where label = 'Think about' limit 1;
    if not found then
        insert into public.not_sold_reasons (label, sort_order) values ('Think about', 2) returning id into new_id;
    end if;
    for r in (select id from public.not_sold_reasons where id != new_id and (lower(label) like '%think about%' or lower(label) like '%think anout%')) loop
        update public.leads set reason_id = new_id where reason_id = r.id;
        delete from public.not_sold_reasons where id = r.id;
    end loop;

end $$;

insert into public.not_sold_reasons (label, sort_order) values
  ('Too much',                              1),
  ('Think about',                           2),
  ('Shop around',                           3),
  ('Spouse not home',                       4),
  ('No demo',                               6),
  ('No one home',                          10),
  ('No show',                              11)
on conflict (label) do nothing;

-- 7. APP SETTINGS TABLE (stores goals & grading baselines per user)
create table if not exists public.app_settings (
  id          uuid primary key default auth.uid(),
  user_id     uuid not null default auth.uid() references auth.users(id),
  nvpil       numeric default 2000,
  slg         numeric default 55,
  ntg         numeric default 80,
  cr          numeric default 50,
  daily_sales numeric default 2,
  weekly_rev  numeric default 5000,
  comm_goal   numeric default 5000,
  updated_at  timestamptz default now()
);

-- ============================================================
-- MIGRATION FOR EXISTING SETUP (Run if you already created tables):
-- ============================================================
do $$ begin
  -- Add user_id to leads
  if not exists (select 1 from information_schema.columns where table_name='leads' and column_name='user_id') then
    alter table public.leads add column user_id uuid references auth.users(id) default auth.uid();
  end if;
  
  -- For settings, since old one used integer ID = 1, we drop and recreate for UUID
  -- (If migrating old settings data is needed, handle carefully. Otherwise just drop)
  if exists (select 1 from information_schema.columns where table_name='app_settings' and data_type='integer' and column_name='id') then
    drop table public.app_settings;
    create table public.app_settings (
      id          uuid primary key default auth.uid(),
      user_id     uuid not null default auth.uid() references auth.users(id),
      nvpil       numeric default 2000,
      slg         numeric default 55,
      ntg         numeric default 80,
      cr          numeric default 50,
      daily_sales numeric default 2,
      weekly_rev  numeric default 5000,
      comm_goal   numeric default 5000,
      updated_at  timestamptz default now()
    );
  end if;
end $$;

-- 8. ROW LEVEL SECURITY (Mandatory for Multi-User)
alter table public.leads enable row level security;
alter table public.not_sold_reasons enable row level security;
alter table public.app_settings enable row level security;

-- Leads: Users can only see and modify their own leads
drop policy if exists "Users can manage their own leads" on public.leads;
create policy "Users can manage their own leads" on public.leads for all using (auth.uid() = user_id);

-- Settings: Users can only see and modify their own settings
drop policy if exists "Users can manage their own settings" on public.app_settings;
create policy "Users can manage their own settings" on public.app_settings for all using (auth.uid() = user_id);

-- Reasons (Shared Data): Anyone logged in can read, update, or insert reasons
drop policy if exists "Authenticated users can read reasons" on public.not_sold_reasons;
create policy "Authenticated users can read reasons" on public.not_sold_reasons for select using (auth.role() = 'authenticated');

drop policy if exists "Authenticated users can modify reasons" on public.not_sold_reasons;
create policy "Authenticated users can modify reasons" on public.not_sold_reasons for all using (auth.role() = 'authenticated');

-- ============================================================
-- MIGRATION: Add quote calculator settings columns to app_settings
-- ============================================================
do $$ begin
  if not exists (select 1 from information_schema.columns where table_name='app_settings' and column_name='opening_price_pct') then
    alter table public.app_settings add column opening_price_pct numeric default 0;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='app_settings' and column_name='admin_default') thenno
    alter table public.app_settings add column admin_default boolean default true;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='app_settings' and column_name='admin_in_opening') then
    alter table public.app_settings add column admin_in_opening boolean default false;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='app_settings' and column_name='overage_pct_leaffilter') then
    alter table public.app_settings add column overage_pct_leaffilter numeric default 40;
  end if;
  if not exists (select 1 from information_schema.columns where table_name='app_settings' and column_name='overage_pct_roofline') then
    alter table public.app_settings add column overage_pct_roofline numeric default 40;
  end if;
end $$;

-- ============================================================
-- MIGRATION: Draw sheet image URL for not-sold leads
-- ============================================================
alter table public.leads add column if not exists draw_sheet_url text;

-- ============================================================
-- MIGRATION: retail_price and par_price for not-sold leads
-- ============================================================
alter table public.leads add column if not exists retail_price numeric(10,2);
alter table public.leads add column if not exists par_price    numeric(10,2);

-- ============================================================
-- MIGRATION: GPS Location Tracking (lat & lng) for map export
-- ============================================================
alter table public.leads add column if not exists lat numeric;
alter table public.leads add column if not exists lng numeric;

-- Storage bucket 'draw-sheets' must be created manually in Supabase Dashboard → Storage
-- Set as Public bucket so images can be viewed without auth tokens

-- ============================================================
-- Google Calendar integration — run once to add lead/customer columns
-- ============================================================
alter table public.leads add column if not exists lead_id          text;
alter table public.leads add column if not exists customer_name    text;
alter table public.leads add column if not exists customer_address text;
alter table public.leads add column if not exists customer_phone   text;
alter table public.leads add column if not exists lead_code        text;

create index if not exists idx_leads_lead_id      on public.leads(lead_id);
create index if not exists idx_leads_cust_phone   on public.leads(customer_phone);

-- ============================================================
-- MIGRATION: Canvass pins for door-knock tracking
-- ============================================================
create table if not exists public.canvass_pins (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users(id),
  lat         numeric     not null,
  lng         numeric     not null,
  status      text        not null,
  created_at  timestamptz default now()
);

alter table public.canvass_pins enable row level security;

drop policy if exists "Users manage own canvass pins" on public.canvass_pins;
create policy "Users manage own canvass pins"
  on public.canvass_pins for all
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create index if not exists idx_canvass_pins_user_created on public.canvass_pins (user_id, created_at desc);

-- ============================================================
-- MIGRATION: IRS business mileage log
-- New tables, plus one nullable column on leads (drove_there).
-- Same statements as migrations/2026-10-18_add_mileage_log.sql.
-- ============================================================
alter table public.leads add column if not exists drove_there boolean;

comment on column public.leads.drove_there is
  'Mileage flag. NULL = normal close (include). true = no-show but the rep drove there. false = cancelled before arrival (exclude).';

create table if not exists public.mileage_settings (
  user_id       uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  home_address  text,
  mileage_rate  numeric(6,4) not null default 0.7600,
  updated_at    timestamptz not null default now(),
  constraint mileage_settings_rate_positive check (mileage_rate > 0)
);

-- Existing databases may still have the old built-in address. Drop it
-- without rewriting any saved row.
alter table public.mileage_settings alter column home_address drop not null;
alter table public.mileage_settings alter column home_address drop default;
alter table public.mileage_settings drop constraint if exists mileage_settings_home_present;

alter table public.mileage_settings enable row level security;

drop policy if exists "Users select own mileage settings" on public.mileage_settings;
drop policy if exists "Users insert own mileage settings" on public.mileage_settings;
drop policy if exists "Users update own mileage settings" on public.mileage_settings;
drop policy if exists "Users delete own mileage settings" on public.mileage_settings;

create policy "Users select own mileage settings"
  on public.mileage_settings for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own mileage settings"
  on public.mileage_settings for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own mileage settings"
  on public.mileage_settings for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own mileage settings"
  on public.mileage_settings for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.mileage_settings to authenticated;

create table if not exists public.mileage_log (
  id                  uuid primary key default gen_random_uuid(),
  user_id             uuid not null default auth.uid() references auth.users(id) on delete cascade,
  log_date            date not null,
  business_purpose    text not null default 'LeafFilter sales appointments',
  note                text,
  home_address        text,
  stops               jsonb not null default '[]'::jsonb,
  legs                jsonb not null default '[]'::jsonb,
  manual_trips        jsonb not null default '[]'::jsonb,
  excluded_stop_ids   jsonb not null default '[]'::jsonb,
  included_stop_ids   jsonb not null default '[]'::jsonb,
  total_miles         numeric(10,1),
  miles_customized    boolean not null default false,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  constraint mileage_log_user_date_key unique (user_id, log_date)
);

alter table public.mileage_log enable row level security;

drop policy if exists "Users select own mileage log" on public.mileage_log;
drop policy if exists "Users insert own mileage log" on public.mileage_log;
drop policy if exists "Users update own mileage log" on public.mileage_log;
drop policy if exists "Users delete own mileage log" on public.mileage_log;

create policy "Users select own mileage log"
  on public.mileage_log for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own mileage log"
  on public.mileage_log for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own mileage log"
  on public.mileage_log for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own mileage log"
  on public.mileage_log for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.mileage_log to authenticated;

create index if not exists mileage_log_user_date_idx
  on public.mileage_log (user_id, log_date desc);

-- ============================================================
-- MIGRATION: No-sale follow-up touches and per-user SMS templates
-- New tables, two nullable columns on leads, and one optional reason.
-- Same statements as migrations/2026-10-18_add_followup_touches.sql.
-- ============================================================
alter table public.leads add column if not exists followup_status text;
alter table public.leads add column if not exists followup_stopped_reason text;

comment on column public.leads.followup_status is
  'Follow-up sequence state: active, stopped, or completed. NULL means the app treats a not-sold lead as active when its reason has a cadence.';
comment on column public.leads.followup_stopped_reason is
  'Why the sequence ended: not_interested, opt_out, wrong_number, rehash_booked, sold, or completed.';

create table if not exists public.followup_touches (
  id          uuid        primary key default gen_random_uuid(),
  user_id     uuid        not null default auth.uid() references auth.users(id) on delete cascade,
  lead_id     uuid        not null references public.leads(id) on delete cascade,
  step_key    text        not null,
  step_num    int,
  sent_at     timestamptz not null default now(),
  created_at  timestamptz not null default now()
);

alter table public.followup_touches enable row level security;

drop policy if exists "Users select own followup touches" on public.followup_touches;
drop policy if exists "Users insert own followup touches" on public.followup_touches;
drop policy if exists "Users update own followup touches" on public.followup_touches;
drop policy if exists "Users delete own followup touches" on public.followup_touches;

create policy "Users select own followup touches"
  on public.followup_touches for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own followup touches"
  on public.followup_touches for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own followup touches"
  on public.followup_touches for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own followup touches"
  on public.followup_touches for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.followup_touches to authenticated;

create index if not exists followup_touches_user_lead_idx
  on public.followup_touches (user_id, lead_id, sent_at desc);

create table if not exists public.followup_templates (
  user_id     uuid        primary key default auth.uid() references auth.users(id) on delete cascade,
  templates   jsonb       not null default '{}'::jsonb,
  updated_at  timestamptz not null default now()
);

alter table public.followup_templates enable row level security;

drop policy if exists "Users select own followup templates" on public.followup_templates;
drop policy if exists "Users insert own followup templates" on public.followup_templates;
drop policy if exists "Users update own followup templates" on public.followup_templates;
drop policy if exists "Users delete own followup templates" on public.followup_templates;

create policy "Users select own followup templates"
  on public.followup_templates for select to authenticated
  using (auth.uid() = user_id);

create policy "Users insert own followup templates"
  on public.followup_templates for insert to authenticated
  with check (auth.uid() = user_id);

create policy "Users update own followup templates"
  on public.followup_templates for update to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users delete own followup templates"
  on public.followup_templates for delete to authenticated
  using (auth.uid() = user_id);

grant select, insert, update, delete on public.followup_templates to authenticated;

insert into public.not_sold_reasons (label, sort_order)
select 'No show', 11
where not exists (
  select 1 from public.not_sold_reasons where lower(trim(label)) = 'no show'
);

-- ============================================================
-- MIGRATION: quote footage and line items on leads
-- Same statements as migrations/2026-10-20_add_lead_footage_quote_items.sql.
-- ============================================================
alter table public.leads add column if not exists footage numeric;
alter table public.leads add column if not exists quote_items jsonb;

-- Same column as migrations/2026-12-09_special_offer_texted_at.sql.
alter table public.leads add column if not exists special_offer_texted_at timestamptz;

-- ============================================================
-- Done! Your tables are ready.
-- ============================================================
