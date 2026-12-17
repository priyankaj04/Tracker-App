-- =====================================================================
-- Show Up · Phase 3 part 3: automatic logging + sounds
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- Run after 3_more.sql. Safe to run again.
-- =====================================================================

-- 1. Logs and money entries can now come from a source on the phone.
--    logs: 'health' = Health Connect.  transactions: 'sms' = bank SMS, 'gmail' = a receipt email.
alter table public.logs drop constraint if exists logs_source_check;
alter table public.logs add constraint logs_source_check
  check (source in ('manual', 'timer', 'reminder', 'health'));

alter table public.transactions drop constraint if exists transactions_source_check;
alter table public.transactions add constraint transactions_source_check
  check (source in ('manual', 'sms', 'gmail'));

-- 2. Every item a source has ever found, so it's added only once, and so
--    "Undo" sticks: an undone item is remembered and never added again.
--    ext_id is the source's own id (Health Connect record id, SMS id, Gmail message id),
--    never the content of the message.
create table if not exists public.auto_seen (
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  source      text not null check (source in ('health', 'sms', 'gmail')),
  ext_id      text not null check (char_length(ext_id) <= 200),
  target      text not null check (target in ('log', 'txn')),
  row_id      uuid not null,               -- the log or transaction it became
  label       text check (char_length(label) <= 80),   -- "Gym · 52 min", "₹420 · Zomato"
  undone      boolean not null default false,
  created_at  timestamptz not null default now(),
  primary key (user_id, source, ext_id)
);
create index if not exists auto_seen_recent on public.auto_seen (user_id, created_at desc);

alter table public.auto_seen enable row level security;
drop policy if exists "own rows" on public.auto_seen;
create policy "own rows" on public.auto_seen for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.auto_seen to authenticated;

-- 3. Which sources are on, and which habit each kind of health data goes to.
--    e.g. {"health": {"on": true, "exercise": "<habit id>", "steps": "<habit id>"},
--          "sms": {"on": true}, "gmail": {"on": true, "email": "you@gmail.com"}}
alter table public.profiles add column if not exists auto jsonb not null default '{}'::jsonb;

-- (profiles.sounds was added by 3_more.sql; the Settings switch uses it.)

-- 4. Tell the API about the new column and table straight away
--    (otherwise the app can say "could not find the 'auto' column ... in the schema cache").
notify pgrst, 'reload schema';
