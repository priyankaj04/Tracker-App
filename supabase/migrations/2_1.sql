-- =====================================================================
-- Show Up · Release 2.1 "Make it stick"
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- Run supabase/schema.sql first (once). This file is safe to run again:
-- every statement checks before creating.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. New columns on existing tables
-- ---------------------------------------------------------------------
-- Has the setup quiz been finished? While false, the app opens the quiz.
alter table public.profiles add column if not exists onboarded boolean not null default false;
-- Saturday/Sunday wake time. Null means "same as weekdays".
alter table public.profiles add column if not exists weekend_wake_time time;
-- Free-text goals from the quiz, plus an optional target weight in kg.
alter table public.profiles add column if not exists goals text check (char_length(goals) <= 500);
alter table public.profiles add column if not exists target_weight numeric check (target_weight between 20 and 300);

-- Priority habits never switch to their mini version on a low-energy day.
alter table public.habits add column if not exists priority boolean not null default false;

-- A log of the mini version: counts for streaks, earns 1 cup.
alter table public.logs add column if not exists is_mini boolean not null default false;

-- ---------------------------------------------------------------------
-- 2. checkins: one energy answer per day
--    The primary key (user_id, day) means a retried check-in from the
--    offline outbox can never create a second row for the same day.
-- ---------------------------------------------------------------------
create table if not exists public.checkins (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  day         date not null,
  energy      text not null check (energy in ('drained', 'low', 'okay', 'great')),
  created_at  timestamptz not null default now(),
  primary key (user_id, day)
);

-- ---------------------------------------------------------------------
-- 3. stickers: images saved from the free-sticker search (Openverse)
--    The image itself lives in Storage (bucket 'stickers'); this row
--    remembers where, plus who made it and under which licence, so the
--    app can always show the credit the licence asks for.
-- ---------------------------------------------------------------------
create table if not exists public.stickers (
  id          uuid primary key,                    -- made on the phone
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  path        text not null,                       -- '<user_id>/<id>.jpg' inside the bucket
  season      int check (season between 1 and 10), -- optional season tag
  title       text,
  creator     text,
  license     text,                                -- 'cc0', 'pdm', 'by', ...
  source_url  text,                                -- the page the image came from
  created_at  timestamptz not null default now()
);
create index if not exists stickers_user_idx on public.stickers (user_id);

-- ---------------------------------------------------------------------
-- 4. Row Level Security: own rows only (same pattern as schema.sql)
-- ---------------------------------------------------------------------
alter table public.checkins enable row level security;
alter table public.stickers enable row level security;

do $$
declare t text;
begin
  foreach t in array array['checkins', 'stickers'] loop
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
  end loop;
end $$;

-- Let signed-in users reach the new tables through the API. Which ROWS
-- they can see is still decided by the "own rows" policies above.
grant select, insert, update, delete on public.checkins to authenticated;
grant select, insert, update, delete on public.stickers to authenticated;

-- ---------------------------------------------------------------------
-- 5. Storage: a PRIVATE bucket for sticker images
--    Each person's files sit in a folder named after their user id, and
--    these policies only allow touching files inside your own folder.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('stickers', 'stickers', false)
on conflict (id) do nothing;

drop policy if exists "stickers: read own" on storage.objects;
create policy "stickers: read own" on storage.objects for select to authenticated
  using (bucket_id = 'stickers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "stickers: add own" on storage.objects;
create policy "stickers: add own" on storage.objects for insert to authenticated
  with check (bucket_id = 'stickers' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "stickers: delete own" on storage.objects;
create policy "stickers: delete own" on storage.objects for delete to authenticated
  using (bucket_id = 'stickers' and (storage.foldername(name))[1] = auth.uid()::text);
