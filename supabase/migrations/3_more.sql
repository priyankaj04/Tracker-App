-- =====================================================================
-- Show Up · Phase 3 part 2: Café, plan that adapts, progress
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- Run after 2_1.sql, 2_1b.sql and 3_money.sql. Safe to run again.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Café: treats you create, what you bought, days saved by a pass
-- ---------------------------------------------------------------------
create table if not exists public.rewards (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  cost        int  not null check (cost between 1 and 100000),
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- A purchase keeps a copy of the name and price, so renaming a treat later
-- never changes history. kind 'pass' = Break day pass.
create table if not exists public.purchases (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  reward_id   uuid references public.rewards (id) on delete set null,
  name        text not null check (char_length(name) between 1 and 40),
  cups        int  not null check (cups between 1 and 100000),
  kind        text not null check (kind in ('treat', 'pass')),
  created_at  timestamptz not null default now()
);

-- One row per saved day. The primary key makes "one pass per day" a database rule.
create table if not exists public.streak_freezes (
  user_id      uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day          date not null,
  purchase_id  uuid references public.purchases (id) on delete set null,
  primary key (user_id, day)
);

-- Your database already has rewards / purchases / streak_freezes from an earlier
-- try, with fewer columns, so "create table if not exists" skipped them above.
-- These lines bring them up to date without touching any rows.
alter table public.rewards        add column if not exists archived boolean not null default false;
alter table public.rewards        add column if not exists created_at timestamptz not null default now();
alter table public.rewards        alter column user_id set default auth.uid();
alter table public.purchases      add column if not exists reward_id uuid references public.rewards (id) on delete set null;
alter table public.purchases      add column if not exists name text;
alter table public.purchases      add column if not exists kind text not null default 'treat';
alter table public.purchases      add column if not exists created_at timestamptz not null default now();
alter table public.purchases      alter column user_id set default auth.uid();
alter table public.streak_freezes add column if not exists purchase_id uuid references public.purchases (id) on delete set null;
alter table public.streak_freezes alter column user_id set default auth.uid();
-- The earlier rewards table had a required "kind"; the app doesn't use it any more.
do $$ begin
  if exists (select 1 from information_schema.columns
             where table_schema = 'public' and table_name = 'rewards' and column_name = 'kind') then
    alter table public.rewards alter column kind drop not null;
  end if;
end $$;

-- ---------------------------------------------------------------------
-- 2. All-time numbers the app can't add up from 120 days of logs:
--    cups ever earned and days logged per habit (for badges).
--    security_invoker = the view runs as YOU, so RLS on logs still applies.
-- ---------------------------------------------------------------------
create or replace view public.cup_totals with (security_invoker = true) as
  select user_id, coalesce(sum(cups), 0)::int as cups, count(distinct log_date)::int as days
  from public.logs group by user_id;

create or replace view public.habit_day_counts with (security_invoker = true) as
  select user_id, habit_id, count(distinct log_date)::int as days
  from public.logs group by user_id, habit_id;

-- ---------------------------------------------------------------------
-- 3. Modes (exam / travel / sick) for a range of days
-- ---------------------------------------------------------------------
create table if not exists public.modes (
  id        uuid primary key,
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind      text not null check (kind in ('exam', 'travel', 'sick')),
  from_day  date not null,
  to_day    date not null,
  check (to_day >= from_day)
);

-- Small profile settings for this phase.
alter table public.profiles add column if not exists sounds boolean not null default true;
alter table public.profiles add column if not exists use_calendar boolean not null default false;
alter table public.profiles add column if not exists dsa_weekly_target int not null default 15 check (dsa_weekly_target between 1 and 200);

-- ---------------------------------------------------------------------
-- 4. Goals with predictions
--    kind 'weight'    target kg, predicted from your weigh-ins
--    kind 'count'     e.g. learn 5 songs: progress / target
--    kind 'checklist' topics to tick off (items is a JSON list)
-- ---------------------------------------------------------------------
create table if not exists public.goals (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('weight', 'count', 'checklist')),
  title       text not null check (char_length(title) between 1 and 60),
  target      numeric(10, 2),
  progress    numeric(10, 2) not null default 0,
  due_date    date,
  habit_id    uuid references public.habits (id) on delete set null,
  items       jsonb not null default '[]'::jsonb,
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Progress gallery: your own photos of your work (private bucket)
-- ---------------------------------------------------------------------
create table if not exists public.progress_photos (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id    uuid references public.habits (id) on delete set null,
  path        text not null,
  caption     text check (char_length(caption) <= 60),
  taken_on    date not null,
  created_at  timestamptz not null default now()
);

insert into storage.buckets (id, name, public) values ('progress', 'progress', false)
on conflict (id) do nothing;

drop policy if exists "progress: read own" on storage.objects;
create policy "progress: read own" on storage.objects for select to authenticated
  using (bucket_id = 'progress' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "progress: add own" on storage.objects;
create policy "progress: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'progress' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "progress: delete own" on storage.objects;
create policy "progress: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'progress' and (storage.foldername(name))[1] = auth.uid()::text);

-- ---------------------------------------------------------------------
-- 6. Internship prep: problems solved, projects, applications
-- ---------------------------------------------------------------------
create table if not exists public.dsa_problems (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  difficulty  text not null check (difficulty in ('easy', 'medium', 'hard')),
  solved_on   date not null,
  created_at  timestamptz not null default now()
);

create table if not exists public.projects (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 50),
  progress    int  not null default 0 check (progress between 0 and 100),
  created_at  timestamptz not null default now()
);

create table if not exists public.applications (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  company     text not null check (char_length(company) between 1 and 50),
  role        text not null check (char_length(role) between 1 and 50),
  stage       text not null check (stage in ('wishlist', 'applied', 'interview', 'offer', 'rejected')),
  stage_date  date not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 7. Row Level Security + API access for every new table
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['rewards', 'purchases', 'streak_freezes', 'modes', 'goals',
                           'progress_photos', 'dsa_problems', 'projects', 'applications'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;

grant select on public.cup_totals to authenticated;
grant select on public.habit_day_counts to authenticated;
