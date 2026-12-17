-- =====================================================================
-- Show Up · Phase 1 database
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- It is safe to run again: every statement checks before creating.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. profiles: one row per person, created automatically at sign-up
-- ---------------------------------------------------------------------
create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  display_name  text not null default 'Priyanka',
  wake_time     time not null default '06:30',
  sleep_time    time not null default '23:30',
  timezone      text not null default 'Asia/Kolkata',
  created_at    timestamptz not null default now()
);

-- When a new user signs up, give them a profile row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (id) values (new.id) on conflict do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------------------------------------------------------------------
-- 2. habits: the "cast" (gym, coding, guitar, ...)
-- ---------------------------------------------------------------------
create table if not exists public.habits (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name            text not null check (char_length(name) between 1 and 40),
  log_type        text not null check (log_type in ('tap', 'amount', 'timer')),
  unit            text not null default 'min',          -- 'min', 'reps', 'kg', 'pages', ...
  goal_amount     numeric,                               -- e.g. 30 (min) or 20 (reps)
  days_per_week   int  not null default 3 check (days_per_week between 1 and 7),
  coach           text not null default 'monica'
                  check (coach in ('monica','rachel','phoebe','joey','chandler','ross')),
  preferred_time  time,                                  -- where the planner tries first
  duration_min    int  not null default 30 check (duration_min between 1 and 600),
  mini_version    text,                                  -- "15 push-ups" for low-energy days
  sort_order      int  not null default 0,
  archived        boolean not null default false,
  created_at      timestamptz not null default now()
);
create index if not exists habits_user_idx on public.habits (user_id) where not archived;

-- ---------------------------------------------------------------------
-- 3. fixed_blocks: times that are never available (college, work)
-- ---------------------------------------------------------------------
create table if not exists public.fixed_blocks (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  label       text not null,
  weekdays    int[] not null default '{1,2,3,4,5}',      -- 0 = Sunday ... 6 = Saturday
  start_time  time not null,
  end_time    time not null check (end_time > start_time),
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. day_plans: every saved version of every day's plan, never overwritten
-- ---------------------------------------------------------------------
create table if not exists public.day_plans (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  plan_date   date not null,
  version     int  not null check (version >= 1),
  source      text not null check (source in ('auto', 'user')),
  -- items: [{ "habitId": "...", "start": 420, "duration": 45 }]  (start = minutes after midnight)
  items       jsonb not null default '[]'::jsonb,
  created_at  timestamptz not null default now(),
  unique (user_id, plan_date, version)
);
create index if not exists day_plans_lookup on public.day_plans (user_id, plan_date desc, version desc);

-- Latest version of each day, ready to read.
create or replace view public.latest_day_plans
with (security_invoker = true) as
select distinct on (user_id, plan_date) *
from public.day_plans
order by user_id, plan_date, version desc;

-- ---------------------------------------------------------------------
-- 5. logs: one row every time you log a habit
--    The id is made on the phone, so a log saved offline and sent twice
--    is still stored once (an "idempotent" write).
-- ---------------------------------------------------------------------
create table if not exists public.logs (
  id            uuid primary key,
  user_id       uuid not null default auth.uid() references auth.users (id) on delete cascade,
  habit_id      uuid not null references public.habits (id) on delete cascade,
  log_date      date not null,                 -- the local day it counts for
  logged_at     timestamptz not null default now(),
  amount        numeric,                       -- minutes, reps, kg ... (null for a tap)
  duration_sec  int,                           -- filled by the timer
  note          text check (char_length(note) <= 280),
  cups          int not null default 1 check (cups between 0 and 20),
  source        text not null default 'manual' check (source in ('manual', 'timer', 'reminder')),
  created_at    timestamptz not null default now()
);
create index if not exists logs_user_date on public.logs (user_id, log_date desc);

-- ---------------------------------------------------------------------
-- 6. Row Level Security: each person can only ever see and change their own rows
-- ---------------------------------------------------------------------
alter table public.profiles     enable row level security;
alter table public.habits       enable row level security;
alter table public.fixed_blocks enable row level security;
alter table public.day_plans    enable row level security;
alter table public.logs         enable row level security;

do $$
declare t text;
begin
  foreach t in array array['habits', 'fixed_blocks', 'logs'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Plans can be added and read, but never edited or deleted: that keeps history honest.
drop policy if exists "read own plans" on public.day_plans;
create policy "read own plans" on public.day_plans for select using (user_id = auth.uid());
drop policy if exists "add own plans" on public.day_plans;
create policy "add own plans" on public.day_plans for insert with check (user_id = auth.uid());

drop policy if exists "own profile" on public.profiles;
create policy "own profile" on public.profiles for all
  using (id = auth.uid()) with check (id = auth.uid());
