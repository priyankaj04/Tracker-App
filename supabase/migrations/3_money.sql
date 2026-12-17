-- =====================================================================
-- Show Up · Phase 3 "Money"
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- Run schema.sql, 2_1.sql and 2_1b.sql first. Safe to run again:
-- every statement checks before creating.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. transactions: every expense and income
--    The id is made on the phone, so a retry from the offline outbox
--    upserts the same row instead of adding a second one.
-- ---------------------------------------------------------------------
create table if not exists public.transactions (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('expense', 'income')),
  amount      numeric(12, 2) not null check (amount > 0 and amount < 10000000),
  category    text not null check (char_length(category) between 1 and 30),
  note        text check (char_length(note) <= 80),
  txn_date    date not null,
  source      text not null default 'manual',
  created_at  timestamptz not null default now()
);
create index if not exists transactions_user_date_idx on public.transactions (user_id, txn_date);

-- ---------------------------------------------------------------------
-- 2. budgets: one monthly limit per category (applies every month)
-- ---------------------------------------------------------------------
create table if not exists public.budgets (
  user_id   uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category  text not null check (char_length(category) between 1 and 30),
  amount    numeric(12, 2) not null check (amount >= 0 and amount < 10000000),
  primary key (user_id, category)
);

-- ---------------------------------------------------------------------
-- 3. savings_goals: what you're saving for and how much is in it
--    Every ₹500 saved earns 10 cups (worked out in the app, not stored).
-- ---------------------------------------------------------------------
create table if not exists public.savings_goals (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  target      numeric(12, 2) not null check (target > 0 and target < 100000000),
  saved       numeric(12, 2) not null default 0 check (saved >= 0 and saved < 100000000),
  archived    boolean not null default false,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 4. subscriptions: things that renew (reminder 2 days before)
-- ---------------------------------------------------------------------
create table if not exists public.subscriptions (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name        text not null check (char_length(name) between 1 and 40),
  amount      numeric(12, 2) not null check (amount > 0 and amount < 10000000),
  cycle       text not null check (cycle in ('monthly', 'yearly', 'once')),
  next_date   date not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Row Level Security: own rows only
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['transactions', 'budgets', 'savings_goals', 'subscriptions'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists "own rows" on public.%I', t);
    execute format(
      'create policy "own rows" on public.%I for all to authenticated
         using (user_id = auth.uid()) with check (user_id = auth.uid())', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
  end loop;
end $$;
