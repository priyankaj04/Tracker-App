// Automatic logging, run for the whole app: useAuto().
//
// When the app opens, and every time it comes back to the front, Health Connect is
// read (at most once a minute); bank SMS and Gmail at most every 10 minutes
// (syncDue in src/logic/auto.ts). What's found is logged straight away:
//   Health Connect → logs (Gym · 52 min, Steps · 8,420)
//   bank SMS, Gmail → expenses (−₹420 · Zomato)
//   LazyPay / Snapmint / Slice SMS → credit used, bills and repayments (Money tab)
// Each item is "claimed" in the auto_seen table first, so it's added once, ever.
// Undo deletes the entry and marks it undone, so it never comes back.
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { useFeedback } from '../components/feedback';
import * as auto from '../data/auto';
import { updateProfileFields } from '../data/extras';
import { dayKey } from '../lib/time';
import type { AutoSettings } from '../lib/types';
import { type AutoSource, type HealthKind, guessHealthMap, healthToLogs, isSamePayment, moneyLabel, syncDue } from '../logic/auto';
import { useApp } from './AppData';
import { useMoney } from './Money';

interface AutoValue {
  settings: AutoSettings;
  available: Record<AutoSource, boolean>; // false in Expo Go
  syncing: boolean;
  lastSync: number | null;
  lastError: string | null;
  recent: auto.SeenRow[];                 // newest first
  /** Read the sources now. Default: all of them; `{ money: false }` = Health Connect only. */
  syncNow: (parts?: { health?: boolean; money?: boolean }) => Promise<number>;
  /** Today's steps so far from Health Connect (null = not connected or can't read yet). */
  stepsToday: { steps: number; at: number } | null;
  refreshSteps: () => Promise<void>;
  connect: (s: AutoSource) => Promise<string>;     // returns a message for a toast
  disconnect: (s: AutoSource) => Promise<void>;
  setHealthHabit: (kind: HealthKind, habitId: string | null) => Promise<void>;
  undo: (row: auto.SeenRow) => Promise<void>;
}

const Ctx = createContext<AutoValue | null>(null);

export function AutoProvider({ children }: { children: ReactNode }) {
  const { profile, setProfile, habits, habitsById, logs, logHabit, deleteLog, ready } = useApp();
  const { txns, saveTxn, deleteTxn, saveCredits } = useMoney();
  const { toast } = useFeedback();
  const [syncing, setSyncing] = useState(false);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [lastError, setLastError] = useState<string | null>(null);
  const [recent, setRecent] = useState<auto.SeenRow[]>([]);
  const busy = useRef(false);
  const [stepsToday, setStepsToday] = useState<{ steps: number; at: number } | null>(null);
  const settings: AutoSettings = profile?.auto ?? {};
  const available = { health: auto.healthAvailable(), sms: auto.smsAvailable(), gmail: auto.gmailAvailable() };

  const saveSettings = useCallback(async (next: AutoSettings) => {
    if (!profile) return;
    await updateProfileFields(profile.id, { auto: next }); // throws until 3_auto.sql runs
    setProfile({ ...profile, auto: next });
  }, [profile, setProfile]);

  const syncNow = useCallback(async (parts: { health?: boolean; money?: boolean } = {}) => {
    const doHealth = parts.health ?? true;
    const doMoney = parts.money ?? true;
    if (busy.current || !profile) return 0;
    busy.current = true;
    setSyncing(true);
    let added = 0;
    const errors: string[] = [];
    const today = dayKey();
    try {
      // ---- Health Connect → logs
      // Health Connect only answers apps that are on screen (reading in the background needs
      // an extra permission we don't ask for), so skip it while e.g. the Google sign-in sheet is open.
      if (doHealth && settings.health?.on && available.health && AppState.currentState === 'active') {
        try {
          const guessed = guessHealthMap(habits);
          const h = settings.health;
          const map = {
            exercise: h.exercise === undefined ? guessed.exercise : h.exercise ?? undefined,
            steps: h.steps === undefined ? guessed.steps : h.steps ?? undefined,
            sleep: h.sleep === undefined ? guessed.sleep : h.sleep ?? undefined,
            weight: h.weight === undefined ? guessed.weight : h.weight ?? undefined,
          };
          const found = healthToLogs(await auto.readHealth(7), map, habitsById, today)
            // Already logged by hand that day? Then the health copy would be a double.
            .filter((l) => !logs.some((x) => x.habitId === l.habitId && x.logDate === l.day));
          const seen = await auto.seenIds('health', found.map((f) => f.extId));
          const fresh = found.filter((f) => !seen.has(f.extId)).map((f) => ({ ...f, rowId: Crypto.randomUUID() }));
          const won = await auto.claim(fresh.map((f) => ({ source: 'health', ext_id: f.extId, target: 'log', row_id: f.rowId, label: f.label })));
          for (const f of fresh.filter((x) => won.has(x.extId))) {
            await logHabit({ id: f.rowId, habitId: f.habitId, day: f.day, at: new Date(f.at), amount: f.amount, durationSec: f.durationSec, source: 'health', quiet: true });
            added += 1;
          }
        } catch (e) { errors.push(`Health Connect: ${e instanceof Error ? e.message : e}`); }
      }

      // ---- bank SMS + Gmail → expenses
      const payments: auto.FoundPayment[] = [];
      const credits: auto.FoundCreditMsg[] = [];
      if (doMoney && settings.sms?.on && available.sms) {
        try { const f = await auto.readSms(7); payments.push(...f.payments); credits.push(...f.credits); } catch (e) { errors.push(`SMS: ${e instanceof Error ? e.message : e}`); }
      }
      if (doMoney && settings.gmail?.on && available.gmail) {
        try { const f = await auto.readGmail(14); payments.push(...f.payments); credits.push(...f.credits); } catch (e) { errors.push(`Gmail: ${e instanceof Error ? e.message : e}`); }
      }
      // ---- pay later apps → credit used, bills, repayments (shown on the Money tab)
      if (credits.length) {
        await saveCredits(credits.map((c) => ({ ...c.found, day: c.day, extId: c.extId, source: c.source })));
      }
      if (payments.length) {
        // The same payment can come from your bank SMS, a receipt email and your own entry: keep one.
        const known = txns.map((t) => ({ amount: t.amount, day: t.txnDate, source: t.source }));
        const keep: (auto.FoundPayment & { rowId: string })[] = [];
        for (const p of payments) {
          const dup = known.some((k) => k.source !== p.source && isSamePayment({ amount: p.found.amount, day: p.day }, k));
          if (dup) continue;
          keep.push({ ...p, rowId: Crypto.randomUUID() });
          known.push({ amount: p.found.amount, day: p.day, source: p.source });
        }
        for (const source of ['sms', 'gmail'] as const) {
          const mine = keep.filter((p) => p.source === source);
          if (!mine.length) continue;
          const seen = await auto.seenIds(source, mine.map((p) => p.extId));
          const fresh = mine.filter((p) => !seen.has(p.extId));
          const won = await auto.claim(fresh.map((p) => ({ source, ext_id: p.extId, target: 'txn', row_id: p.rowId, label: moneyLabel(p.found) })));
          for (const p of fresh.filter((x) => won.has(x.extId))) {
            await saveTxn({ id: p.rowId, kind: p.found.kind, amount: p.found.amount, category: p.found.category, note: p.found.merchant, txnDate: p.day, source });
            added += 1;
          }
        }
      }
      setRecent(await auto.recentAuto().catch(() => []));
      setLastSync(Date.now());
    } finally {
      setLastError(errors.length ? errors.join('\n') : null);
      busy.current = false;
      setSyncing(false);
    }
    return added;
  }, [profile, settings, available.health, available.sms, available.gmail, habits, habitsById, logs, logHabit, txns, saveTxn, saveCredits]);

  // Today's steps for Home. Health Connect only answers while the app is on screen.
  const healthOn = !!(settings.health?.on && available.health);
  const refreshSteps = useCallback(async () => {
    if (!healthOn || AppState.currentState !== 'active') return;
    const steps = await auto.readStepsToday();
    if (steps !== null) setStepsToday({ steps, at: Date.now() });
  }, [healthOn]);

  // On open, and every time the app comes back to the front (see syncDue for how often).
  const syncRef = useRef(syncNow);
  useEffect(() => { syncRef.current = syncNow; }, [syncNow]);
  const stepsRef = useRef(refreshSteps);
  useEffect(() => { stepsRef.current = refreshSteps; }, [refreshSteps]);
  const anyOn = !!(settings.health?.on || settings.sms?.on || settings.gmail?.on);
  useEffect(() => {
    if (!ready || !anyOn) return;
    const last = { health: 0, money: 0 };
    const run = async () => {
      const now = Date.now();
      const due = syncDue(last, now);
      void stepsRef.current(); // cheap: always refresh the steps card
      if (!due.health && !due.money) return;
      if (due.health) last.health = now;
      if (due.money) last.money = now;
      const n = await syncRef.current({ health: due.health, money: due.money }).catch(() => 0);
      if (n > 0) toast(`Added ${n} automatically · see Inbox to undo`);
    };
    void run();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void run(); });
    return () => sub.remove();
  }, [ready, anyOn, toast]);

  // The "Added automatically" list loads even when nothing new was found.
  useEffect(() => {
    if (!ready) return;
    auto.recentAuto().then(setRecent).catch(() => {});
  }, [ready]);

  const connect = useCallback(async (source: AutoSource): Promise<string> => {
    if (source === 'health') {
      const n = await auto.connectHealth();
      if (!n) return 'Nothing was allowed. You can change this in Health Connect.';
      const g = guessHealthMap(habits);
      // A kind with no matching habit is left out (not saved as "none"), so it keeps
      // being guessed: a Gym habit you add later still gets your workouts.
      await saveSettings({ ...settings, health: { on: true, exercise: g.exercise, steps: g.steps, sleep: g.sleep, weight: g.weight } });
      return 'Health Connect on';
    }
    if (source === 'sms') {
      if (!(await auto.connectSms())) return 'SMS access not allowed';
      await saveSettings({ ...settings, sms: { on: true } });
      return 'Bank SMS on';
    }
    const email = await auto.connectGmail();
    if (!email) return 'Gmail sign-in cancelled';
    await saveSettings({ ...settings, gmail: { on: true, email } });
    return `Gmail on · ${email}`;
  }, [habits, settings, saveSettings]);

  const disconnect = useCallback(async (source: AutoSource) => {
    if (source === 'gmail') await auto.disconnectGmail();
    const current = settings[source] ?? {};
    await saveSettings({ ...settings, [source]: { ...current, on: false } });
  }, [settings, saveSettings]);

  const setHealthHabit = useCallback(async (kind: HealthKind, habitId: string | null) => {
    await saveSettings({ ...settings, health: { on: settings.health?.on ?? false, ...settings.health, [kind]: habitId } });
  }, [settings, saveSettings]);

  const undo = useCallback(async (row: auto.SeenRow) => {
    if (row.target === 'log') await deleteLog(row.row_id);
    else await deleteTxn(row.row_id);
    setRecent((prev) => prev.map((r) => (r.ext_id === row.ext_id && r.source === row.source ? { ...r, undone: true } : r)));
    await auto.markUndone(row.source, row.ext_id);
  }, [deleteLog, deleteTxn]);

  const value: AutoValue = { settings, available, syncing, lastSync, lastError, recent, syncNow, stepsToday, refreshSteps, connect, disconnect, setHealthHabit, undo };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuto(): AutoValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useAuto must be used inside <AutoProvider>');
  return v;
}
