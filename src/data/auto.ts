// Automatic logging: reading the phone. The rules (what counts as a payment,
// which habit a workout goes to) are pure functions in src/logic/auto.ts.
//
//   Health Connect  workouts, steps, sleep, weight      (react-native-health-connect)
//   Bank SMS        payment messages                    (our own small module: modules/sms-inbox)
//                   + pay later apps (LazyPay, Snapmint, Slice): credit used, bills, repayments
//   Gmail           receipt emails (subject + preview)  (Google sign-in, read-only Gmail scope)
//
// All three need the installed app (EAS build); in Expo Go they report "needs the installed app".
// Nothing from your messages leaves the phone except the expense it becomes
// (amount, merchant, category) and the message's id, so it's never added twice.
import { isRunningInExpoGo } from 'expo';
import { PermissionsAndroid, Platform } from 'react-native';
import { SmsInbox } from '../../modules/sms-inbox';
import { supabase } from '../lib/supabase';
import { addDays, dayKey } from '../lib/time';
import { type AutoSource, type FoundMoney, type HealthItem, parseEmail } from '../logic/auto';
import { CREDIT_START_DAY, type FoundCredit, classifySms, creditProviderOf } from '../logic/credit';

export class NeedsInstalledApp extends Error {
  constructor() { super('This needs the installed app (the APK), not Expo Go.'); }
}

const localDay = (iso: string | number) => dayKey(new Date(iso));

// ------------------------------------------------------------------ Health Connect

// Loaded only outside Expo Go: in Expo Go the native part is missing and importing it would crash.
type HC = typeof import('react-native-health-connect');
function healthLib(): HC | null {
  if (isRunningInExpoGo() || Platform.OS !== 'android') return null;
  try { return require('react-native-health-connect') as HC; } catch { return null; }
}
const HEALTH_TYPES = ['ExerciseSession', 'Steps', 'SleepSession', 'Weight'] as const;

export const healthAvailable = () => healthLib() !== null;

/** Ask for read access to workouts, steps, sleep and weight. Returns how many were allowed. */
export async function connectHealth(): Promise<number> {
  const H = healthLib();
  if (!H) throw new NeedsInstalledApp();
  const status = await H.getSdkStatus();
  if (status !== H.SdkAvailabilityStatus.SDK_AVAILABLE) throw new Error('Install or update Health Connect from the Play Store first.');
  await H.initialize();
  const granted = await H.requestPermission(HEALTH_TYPES.map((recordType) => ({ accessType: 'read' as const, recordType })));
  return granted.length;
}

export function openHealthSettings() { healthLib()?.openHealthConnectSettings(); }

/** Health data from the last `days` days. Kinds you didn't allow are skipped quietly. */
export async function readHealth(days = 7): Promise<HealthItem[]> {
  const H = healthLib();
  if (!H) return [];
  await H.initialize();
  const now = new Date();
  const start = new Date(now.getTime() - days * 86400000);
  const between = (a: Date, b: Date) => ({ operator: 'between' as const, startTime: a.toISOString(), endTime: b.toISOString() });
  const out: HealthItem[] = [];

  const safe = async <T,>(work: () => Promise<T>): Promise<T | null> => { try { return await work(); } catch { return null; } };

  const ex = await safe(() => H.readRecords('ExerciseSession', { timeRangeFilter: between(start, now) }));
  for (const r of ex?.records ?? []) {
    const minutes = (new Date(r.endTime).getTime() - new Date(r.startTime).getTime()) / 60000;
    out.push({ extId: `ex:${r.metadata?.id ?? r.startTime}`, kind: 'exercise', day: localDay(r.endTime), at: r.endTime, minutes, title: r.title });
  }
  const sleep = await safe(() => H.readRecords('SleepSession', { timeRangeFilter: between(start, now) }));
  for (const r of sleep?.records ?? []) {
    const minutes = (new Date(r.endTime).getTime() - new Date(r.startTime).getTime()) / 60000;
    out.push({ extId: `sl:${r.metadata?.id ?? r.startTime}`, kind: 'sleep', day: localDay(r.endTime), at: r.endTime, minutes });
  }
  const weight = await safe(() => H.readRecords('Weight', { timeRangeFilter: between(start, now) }));
  for (const r of weight?.records ?? []) {
    out.push({ extId: `w:${r.metadata?.id ?? r.time}`, kind: 'weight', day: localDay(r.time), at: r.time, kg: r.weight.inKilograms });
  }
  // Steps: one total per finished day (Health Connect adds up every app's steps without double counting).
  for (let i = 1; i <= days; i++) {
    const day = addDays(dayKey(now), -i);
    const from = new Date(`${day}T00:00:00`);
    const to = new Date(`${addDays(day, 1)}T00:00:00`);
    const agg = await safe(() => H.aggregateRecord({ recordType: 'Steps', timeRangeFilter: between(from, to) }));
    const steps = (agg as { COUNT_TOTAL?: number } | null)?.COUNT_TOTAL ?? 0;
    if (steps > 0) out.push({ extId: `steps:${day}`, kind: 'steps', day, at: to.toISOString(), steps });
  }
  return out;
}

/**
 * Today's steps so far (midnight → now), added up by Health Connect across every app
 * and watch without double counting. null if Health Connect can't be read right now
 * (not allowed, not installed, or the app isn't on screen).
 */
export async function readStepsToday(): Promise<number | null> {
  const H = healthLib();
  if (!H) return null;
  try {
    await H.initialize();
    const from = new Date(`${dayKey()}T00:00:00`);
    const agg = await H.aggregateRecord({
      recordType: 'Steps',
      timeRangeFilter: { operator: 'between', startTime: from.toISOString(), endTime: new Date().toISOString() },
    });
    return (agg as { COUNT_TOTAL?: number }).COUNT_TOTAL ?? 0;
  } catch {
    return null;
  }
}

/**
 * Steps per day for the last `days` days (today included, at most 30: older data needs
 * an extra Health Connect permission). [] if Health Connect can't be read right now.
 */
export async function readStepsDaily(days: number): Promise<{ day: string; steps: number }[]> {
  const H = healthLib();
  if (!H) return [];
  try {
    await H.initialize();
    const today = dayKey();
    const out: { day: string; steps: number }[] = [];
    for (let i = Math.min(30, days) - 1; i >= 0; i--) {
      const day = addDays(today, -i);
      const from = new Date(`${day}T00:00:00`);
      const to = i === 0 ? new Date() : new Date(`${addDays(day, 1)}T00:00:00`);
      const agg = await H.aggregateRecord({ recordType: 'Steps', timeRangeFilter: { operator: 'between', startTime: from.toISOString(), endTime: to.toISOString() } });
      out.push({ day, steps: (agg as { COUNT_TOTAL?: number }).COUNT_TOTAL ?? 0 });
    }
    return out;
  } catch {
    return [];
  }
}

// ------------------------------------------------------------------ bank SMS

export const smsAvailable = () => SmsInbox !== null;

export async function connectSms(): Promise<boolean> {
  if (!SmsInbox) throw new NeedsInstalledApp();
  const result = await PermissionsAndroid.request(PermissionsAndroid.PERMISSIONS.READ_SMS, {
    title: 'Read bank messages?',
    message: 'Show Up reads payment messages from your bank to add expenses for you. Other messages are skipped and nothing is sent anywhere.',
    buttonPositive: 'Allow',
    buttonNegative: 'Not now',
  });
  return result === PermissionsAndroid.RESULTS.GRANTED;
}

export interface FoundPayment { source: 'sms' | 'gmail'; extId: string; day: string; found: FoundMoney }
/** A credit (pay later) message: credit used, a bill, or a repayment. */
export interface FoundCreditMsg { source: 'sms' | 'gmail'; extId: string; day: string; found: FoundCredit }
export interface Found { payments: FoundPayment[]; credits: FoundCreditMsg[] }

/**
 * Bank SMS from the last `days` days become payments. Credit app SMS (LazyPay, Snapmint,
 * Slice) are read further back, from CREDIT_START_DAY (at most 60 days), so a bill and its
 * repayment next month are both seen. Rules: classifySms in src/logic/credit.ts.
 */
export async function readSms(days = 7): Promise<Found> {
  const none: Found = { payments: [], credits: [] };
  if (!SmsInbox) return none;
  const granted = await PermissionsAndroid.check(PermissionsAndroid.PERMISSIONS.READ_SMS);
  if (!granted) return none;
  const paymentsFrom = addDays(dayKey(), -days);
  const creditFrom = [CREDIT_START_DAY, addDays(dayKey(), -60)].sort().reverse()[0]; // the later of the two
  const from = [paymentsFrom, creditFrom].sort()[0];
  const list = await SmsInbox.read(new Date(`${from}T00:00:00`).getTime(), 1500);
  const out: Found = { payments: [], credits: [] };
  for (const m of list) {
    const day = localDay(m.date);
    const extId = `sms:${m.id}`;
    const { credit, money } = classifySms(m.address, m.body, day);
    if (credit && day >= CREDIT_START_DAY) out.credits.push({ source: 'sms', extId, day, found: credit });
    if (money && day > paymentsFrom) out.payments.push({ source: 'sms', extId, day, found: money });
  }
  return out;
}

// ------------------------------------------------------------------ Gmail

const GMAIL_SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
type GS = typeof import('@react-native-google-signin/google-signin');
function googleLib(): GS | null {
  if (isRunningInExpoGo() || Platform.OS !== 'android') return null;
  try {
    const lib = require('@react-native-google-signin/google-signin') as GS;
    lib.GoogleSignin.configure({
      scopes: [GMAIL_SCOPE],
      // Optional: the "Web application" client id from Google Cloud (not a secret). See docs/AUTO-LOGGING.md.
      webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID || undefined,
    });
    return lib;
  } catch { return null; }
}

export const gmailAvailable = () => googleLib() !== null;

/** Sign in with Google and allow reading Gmail. Returns the email address, or null if cancelled. */
export async function connectGmail(): Promise<string | null> {
  const G = googleLib();
  if (!G) throw new NeedsInstalledApp();
  await G.GoogleSignin.hasPlayServices();
  try {
    const res = await G.GoogleSignin.signIn();
    if (res.type !== 'success') return null;
    return res.data.user.email;
  } catch (e) {
    // Code 10 (DEVELOPER_ERROR) means Google doesn't know this app yet: no Android OAuth
    // client with this package name + signing SHA-1 in Google Cloud. See docs/AUTO-LOGGING.md.
    const code = (e as { code?: string | number }).code;
    if (String(code) === '10' || String(e).includes('DEVELOPER_ERROR')) {
      throw new Error('Gmail is not set up in Google Cloud yet (see docs/AUTO-LOGGING.md).');
    }
    throw e;
  }
}

export async function disconnectGmail() {
  const G = googleLib();
  if (!G) return;
  try { await G.GoogleSignin.revokeAccess(); } catch { /* already gone */ }
  try { await G.GoogleSignin.signOut(); } catch { /* already gone */ }
}

// Receipts, plus bank transaction alerts ("INR 50.00 has been DEBITED").
const RECEIPT_QUERY = '(receipt OR invoice OR "order confirmation" OR "payment successful" OR "payment received" OR renewal OR "thank you for your order" OR "your order" OR debited OR credited OR "transaction alert")';

/**
 * Receipts and bank alerts from the last `days` days. Only each email's sender, subject and Gmail's
 * short preview are read (format=metadata): never the full email.
 */
export async function readGmail(days = 14): Promise<Found> {
  const G = googleLib();
  const out: Found = { payments: [], credits: [] };
  if (!G) return out;
  const silent = await G.GoogleSignin.signInSilently();
  if (silent.type !== 'success') return out;
  const { accessToken } = await G.GoogleSignin.getTokens();
  const auth = { Authorization: `Bearer ${accessToken}` };
  const after = addDays(dayKey(), -days).replace(/-/g, '/');
  const q = encodeURIComponent(`after:${after} ${RECEIPT_QUERY}`);
  const list = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${q}&maxResults=100`, { headers: auth });
  if (!list.ok) throw new Error(`Gmail said ${list.status}`);
  const ids = ((await list.json()).messages ?? []) as { id: string }[];
  // Skip emails already added (or undone) before, so each sync only opens new ones.
  const seen = await seenIds('gmail', ids.map(({ id }) => `gm:${id}`));
  for (const { id } of ids) {
    if (seen.has(`gm:${id}`)) continue;
    const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`, { headers: auth });
    if (!r.ok) continue;
    const m = await r.json() as { snippet?: string; internalDate?: string; payload?: { headers?: { name: string; value: string }[] } };
    const h = (name: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === name)?.value ?? '';
    const day = localDay(Number(m.internalDate ?? Date.now()));
    const text = `${h('subject')} ${m.snippet ?? ''}`;
    // A bank alert for paying LazyPay/Snapmint/Slice is a repayment, not an expense.
    // Purchases are taken from SMS only, so an email copy never counts a purchase twice.
    const c = creditProviderOf(h('from'), text);
    if (c) {
      const { credit } = classifySms(h('from'), text, day);
      if (credit && credit.kind !== 'spend' && day >= CREDIT_START_DAY) out.credits.push({ source: 'gmail', extId: `gm:${id}`, day, found: credit });
      if (credit || c.fromProvider) continue;
    }
    const found = parseEmail(h('from'), h('subject'), m.snippet ?? '');
    if (found) out.payments.push({ source: 'gmail', extId: `gm:${id}`, day, found });
  }
  return out;
}

// ------------------------------------------------------------------ "seen" list (Supabase)

export interface SeenRow { source: AutoSource; ext_id: string; target: 'log' | 'txn'; row_id: string; label: string; undone?: boolean; created_at?: string }

/**
 * Claim items before adding them. The primary key (user, source, ext_id) means each
 * item can only ever be claimed once, even if two syncs race. Returns the ids we won.
 */
export async function claim(rows: SeenRow[]): Promise<Set<string>> {
  if (!rows.length) return new Set();
  const { data, error } = await supabase.from('auto_seen')
    .upsert(rows, { onConflict: 'user_id,source,ext_id', ignoreDuplicates: true })
    .select('ext_id');
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.ext_id as string));
}

/** Already-seen ids among these, so we don't even try them again. */
export async function seenIds(source: AutoSource, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const { data, error } = await supabase.from('auto_seen').select('ext_id').eq('source', source).in('ext_id', ids);
  if (error) throw new Error(error.message);
  return new Set((data ?? []).map((r) => r.ext_id as string));
}

export async function recentAuto(limit = 30): Promise<SeenRow[]> {
  const { data, error } = await supabase.from('auto_seen').select('*').order('created_at', { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  return (data ?? []) as SeenRow[];
}

/** Undo: remember it as undone, so the next sync never adds it again. */
export async function markUndone(source: AutoSource, extId: string) {
  const { error } = await supabase.from('auto_seen').update({ undone: true }).eq('source', source).eq('ext_id', extId);
  if (error) throw new Error(error.message);
}
