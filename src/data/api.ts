// Reading data from Supabase. Writes go through queue.ts so they work offline.
import { supabase } from '../lib/supabase';
import { addDays, dayKey } from '../lib/time';
import type { Budget, CreditEvent, Checkin, DayPlan, FixedBlock, Habit, LogEntry, Profile, SavingsGoal, Sticker, Subscription, Transaction } from '../lib/types';
import { fromHabit, fromProfile, toBlock, toBudget, toCheckin, toCredit, toGoal, toHabit, toLog, toPlan, toProfile, toSticker, toSub, toTxn } from './mappers';

/** How far back the app loads logs: enough for streaks and stats. */
export const HISTORY_DAYS = 120;

function check<T>(result: { data: T | null; error: { message: string } | null }): T {
  if (result.error) throw new Error(result.error.message);
  return result.data as T;
}

export async function fetchProfile(): Promise<Profile | null> {
  const data = check(await supabase.from('profiles').select('*').maybeSingle());
  return data ? toProfile(data) : null;
}

export async function updateProfile(p: Profile) {
  check(await supabase.from('profiles').update(fromProfile(p)).eq('id', p.id));
}

export async function fetchHabits(): Promise<Habit[]> {
  const data = check(await supabase.from('habits').select('*').eq('archived', false).order('sort_order'));
  return (data ?? []).map(toHabit);
}

export async function saveHabit(h: Omit<Habit, 'id'> & { id?: string }): Promise<Habit> {
  const data = check(await supabase.from('habits').upsert(fromHabit(h)).select().single());
  if (!data) throw new Error('Habit was not saved');
  return toHabit(data);
}

/** Archive instead of delete, so old logs and plans still make sense. */
export async function archiveHabit(id: string) {
  check(await supabase.from('habits').update({ archived: true }).eq('id', id));
}

export async function fetchBlocks(): Promise<FixedBlock[]> {
  const data = check(await supabase.from('fixed_blocks').select('*').order('start_time'));
  return (data ?? []).map(toBlock);
}

export async function saveBlock(b: Omit<FixedBlock, 'id'> & { id?: string }) {
  check(await supabase.from('fixed_blocks').upsert({
    ...(b.id ? { id: b.id } : {}), label: b.label, weekdays: b.weekdays, start_time: b.startTime, end_time: b.endTime,
  }));
}

export async function deleteBlock(id: string) {
  check(await supabase.from('fixed_blocks').delete().eq('id', id));
}

export async function fetchRecentLogs(): Promise<LogEntry[]> {
  const since = addDays(dayKey(), -HISTORY_DAYS);
  const data = check(await supabase.from('logs').select('*').gte('log_date', since).order('logged_at'));
  return (data ?? []).map(toLog);
}

/** Latest plan version for one day, or null if that day was never planned. */
export async function fetchLatestPlan(planDate: string): Promise<DayPlan | null> {
  const data = check(await supabase.from('day_plans').select('*').eq('plan_date', planDate)
    .order('version', { ascending: false }).limit(1).maybeSingle());
  return data ? toPlan(data) : null;
}

/** Every saved version of one day, oldest first: the full edit history. */
export async function fetchPlanVersions(planDate: string): Promise<DayPlan[]> {
  const data = check(await supabase.from('day_plans').select('*').eq('plan_date', planDate).order('version'));
  return (data ?? []).map(toPlan);
}

/** Latest plan for each of the last n days (for the History screen). */
export async function fetchRecentPlans(days: number): Promise<DayPlan[]> {
  const since = addDays(dayKey(), -days);
  const data = check(await supabase.from('latest_day_plans').select('*').gte('plan_date', since).order('plan_date', { ascending: false }));
  return (data ?? []).map(toPlan);
}

/** Today's (or any day's) morning check-in, or null if there wasn't one. */
export async function fetchCheckin(day: string): Promise<Checkin | null> {
  const data = check(await supabase.from('checkins').select('*').eq('day', day).maybeSingle());
  return data ? toCheckin(data) : null;
}

export async function fetchStickers(): Promise<Sticker[]> {
  const data = check(await supabase.from('stickers').select('*').order('created_at'));
  return (data ?? []).map(toSticker);
}

// ---- Money (Phase 3) ----
/** Transactions from the start of last month on (enough for this month and the comparison). */
export async function fetchTransactions(since: string): Promise<Transaction[]> {
  const data = check(await supabase.from('transactions').select('*').gte('txn_date', since).order('txn_date', { ascending: false }).order('created_at', { ascending: false }));
  return (data ?? []).map(toTxn);
}
export async function fetchBudgets(): Promise<Budget[]> {
  return (check(await supabase.from('budgets').select('*').order('category')) ?? []).map(toBudget);
}
export async function fetchGoals(): Promise<SavingsGoal[]> {
  return (check(await supabase.from('savings_goals').select('*').eq('archived', false).order('created_at')) ?? []).map(toGoal);
}
/** Credit (pay later) events from `since` on. [] until 3_credit.sql has been run, so Money still loads. */
export async function fetchCreditEvents(since: string): Promise<CreditEvent[]> {
  const { data, error } = await supabase.from('credit_events').select('*').gte('event_day', since).order('event_day');
  if (error) return [];
  return (data ?? []).map(toCredit);
}

export async function fetchSubscriptions(): Promise<Subscription[]> {
  return (check(await supabase.from('subscriptions').select('*').order('next_date')) ?? []).map(toSub);
}
