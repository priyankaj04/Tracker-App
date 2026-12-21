-- =====================================================================
-- Show Up · Pay later / credit apps (LazyPay, Snapmint, Slice)
-- Paste this whole file into Supabase → SQL Editor → "Run".
-- Run after 3_auto.sql. Safe to run again.
-- =====================================================================

-- One row per credit SMS that mattered:
--   spend  = bought something on credit (it is ALSO saved as an expense that day)
--   bill   = a bill or EMI reminder (amount + due day)
--   repaid = paid it back (never counted as spending again)
-- ext_id is the message's id ("sms:123"), never its text, so each one is saved once.
create table if not exists public.credit_events (
  id          uuid primary key,
  user_id     uuid not null default auth.uid() references auth.users (id) on delete cascade,
  provider    text not null check (provider in ('lazypay', 'snapmint', 'slice')),
  kind        text not null check (kind in ('spend', 'bill', 'repaid')),
  amount      numeric(12, 2) not null check (amount > 0 and amount < 10000000),
  event_day   date not null,
  due_day     date,
  merchant    text check (char_length(merchant) <= 80),
  source      text not null default 'sms' check (source in ('sms', 'gmail', 'manual')),
  ext_id      text not null check (char_length(ext_id) <= 200),
  created_at  timestamptz not null default now(),
  unique (user_id, ext_id)
);
create index if not exists credit_events_user_day on public.credit_events (user_id, event_day);

alter table public.credit_events enable row level security;
drop policy if exists "own rows" on public.credit_events;
create policy "own rows" on public.credit_events for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on public.credit_events to authenticated;

notify pgrst, 'reload schema';
