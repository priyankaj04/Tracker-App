// The offline "outbox".
//
// Every write (a log, a saved plan, a habit, a fixed time) goes into this small queue on the phone
// FIRST, then we try to send it to Supabase. If there's no internet, it simply
// waits and is sent next time. That's the only thing the phone keeps long-term:
// once a write reaches Supabase it is removed from here.
//
// Why is sending twice safe? Logs carry an id made on the phone, and we use
// "upsert" (insert, or do nothing if that id already exists), so a retry never
// creates a duplicate. Plans have a unique (date, version) pair for the same reason.
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '../lib/supabase';
import type { Energy, LogEntry, PlanItem } from '../lib/types';
import { fromLog } from './mappers';

const KEY = 'showup.outbox.v1';

export type OutboxItem =
  | { kind: 'log'; log: LogEntry }
  | { kind: 'deleteLog'; id: string }
  | { kind: 'plan'; planDate: string; version: number; source: 'auto' | 'user'; items: PlanItem[] }
  | { kind: 'checkin'; day: string; energy: Energy; useMini: boolean }
  // Generic writes for the money tables. Rows carry ids made on the phone (or a
  // natural key like budgets' category), so sending twice rewrites the same row.
  | { kind: 'upsert'; table: SyncTable; row: Record<string, unknown>; onConflict: string }
  | { kind: 'delete'; table: SyncTable; id: string };

export type MoneyTable = 'transactions' | 'budgets' | 'savings_goals' | 'subscriptions' | 'credit_events';
/** Every table the generic upsert/delete writes can reach. */
export type SyncTable = MoneyTable | 'habits' | 'fixed_blocks' | 'rewards' | 'purchases' | 'streak_freezes' | 'modes' | 'goals'
  | 'progress_photos' | 'dsa_problems' | 'projects' | 'applications';

async function read(): Promise<OutboxItem[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as OutboxItem[]) : [];
  } catch {
    return []; // a damaged queue should never crash the app
  }
}

const write = (items: OutboxItem[]) => AsyncStorage.setItem(KEY, JSON.stringify(items));

/** Add a write to the outbox, then try to send everything. */
export async function enqueue(item: OutboxItem): Promise<void> {
  const items = await read();
  items.push(item);
  await write(items);
  void flush(); // "void" = start it, but don't wait for it
}

export async function pendingCount(): Promise<number> {
  return (await read()).length;
}

let flushing = false;

/**
 * Send queued writes in order.
 * - offline (no answer from the server): stop, keep everything, try again later.
 * - rejected (the server answered "no", e.g. a table from a migration you haven't run yet):
 *   keep that write for later but carry on with the rest, so one stuck write never blocks your logs.
 */
export async function flush(): Promise<{ sent: number; left: number }> {
  if (flushing) return { sent: 0, left: (await read()).length };
  flushing = true;
  let sent = 0;
  try {
    const items = await read();
    const kept: OutboxItem[] = [];
    let i = 0;
    for (; i < items.length; i++) {
      const result = await send(items[i]);
      if (result === 'offline') break;
      if (result === 'rejected') kept.push(items[i]);
      else sent += 1;
      await write([...kept, ...items.slice(i + 1)]);
    }
    const left = [...kept, ...items.slice(i)];
    return { sent, left: left.length };
  } finally {
    flushing = false;
  }
}

type SendResult = 'sent' | 'offline' | 'rejected';

/** A Supabase error with a code is the server saying no; without one, the request never arrived. */
const status = (error: { code?: string } | null): SendResult => (!error ? 'sent' : error.code ? 'rejected' : 'offline');

async function send(item: OutboxItem): Promise<SendResult> {
  try {
    if (item.kind === 'log') {
      const { error } = await supabase.from('logs').upsert(fromLog(item.log), { onConflict: 'id', ignoreDuplicates: true });
      return status(error);
    }
    if (item.kind === 'deleteLog') {
      const { error } = await supabase.from('logs').delete().eq('id', item.id);
      return status(error);
    }
    if (item.kind === 'upsert') {
      const { error } = await supabase.from(item.table).upsert(item.row, { onConflict: item.onConflict });
      return status(error);
    }
    if (item.kind === 'delete') {
      const { error } = await supabase.from(item.table).delete().eq('id', item.id);
      return status(error);
    }
    if (item.kind === 'checkin') {
      // One check-in per day: (user_id, day) is the key, so a retry just rewrites the same row.
      const { error } = await supabase.from('checkins').upsert(
        { day: item.day, energy: item.energy, use_mini: item.useMini }, { onConflict: 'user_id,day' });
      return status(error);
    }
    const { error } = await supabase.from('day_plans').insert({
      plan_date: item.planDate, version: item.version, source: item.source, items: item.items,
    });
    // 23505 = "unique violation": this exact version is already saved, so it's done.
    return error?.code === '23505' ? 'sent' : status(error);
  } catch {
    return 'offline';
  }
}
