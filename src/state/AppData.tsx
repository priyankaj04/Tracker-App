// One shared "brain" for the whole app, using React Context.
//
// Screens call useApp() to read data (habits, logs, today's plan) and to do
// things (log a habit, save a plan). Keeping this in one place means every
// screen sees the same up-to-date numbers.
//
// Data flow for a log:
//   screen → logHabit() → add to `logs` state immediately (so the UI updates
//   instantly, "optimistic update") → put it in the outbox (queue.ts) →
//   outbox sends it to Supabase when online.
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as api from '../data/api';
import { fromBlock, fromHabit } from '../data/mappers';
import { enqueue, flush, pendingCount } from '../data/queue';
import * as stickerApi from '../data/stickers';
import { dayKey } from '../lib/time';
import type { Checkin, DayPlan, Energy, FixedBlock, Habit, LogEntry, PlanItem, Profile, Sticker } from '../lib/types';
import { effectiveItems } from '../logic/energy';
import { useFeedback } from '../components/feedback';
import { setSoundsOn } from '../lib/effects';
import { friendlyError } from '../lib/net';
import { logCelebration } from '../logic/celebrate';
import { type DayExtras, buildDayPlan } from '../logic/planner';
import type { SetupResult } from '../logic/setup';
import { cupsForLog } from '../logic/rewards';
import { currentStreak } from '../logic/streaks';
import { STARTER_HABITS } from './starter';

export type HabitDraft = Omit<Habit, 'id'> & { id?: string };
export type BlockDraft = Omit<FixedBlock, 'id'> & { id?: string };

export interface ActiveTimer { habitId: string; startedAt: number }
const TIMER_KEY = 'showup.timer.v1';

interface NewLog {
  habitId: string;
  amount?: number | null;
  durationSec?: number | null;
  note?: string | null;
  source?: LogEntry['source'];
  mini?: boolean; // did the mini version
  day?: string;   // log for an earlier day ("Catch up on yesterday"); default today
  id?: string;    // made by the caller (automatic logging claims the id first)
  quiet?: boolean; // no celebration (automatic logs)
  at?: Date;      // when it happened; default now
}

interface AppValue {
  ready: boolean;
  error: string | null;
  profile: Profile | null;
  habits: Habit[];
  habitsById: Record<string, Habit>;
  blocks: FixedBlock[];
  logs: LogEntry[];
  todayPlan: DayPlan | null;
  todayItems: PlanItem[];  // today's plan with MINI worked out from the check-in: use this on screens
  pending: number;
  timer: ActiveTimer | null;
  checkin: Checkin | null;               // today's morning check-in
  stickers: Sticker[];
  stickerLinks: Record<string, string>;  // storage path → signed link to show it
  refresh: () => Promise<void>;
  logHabit: (input: NewLog) => Promise<LogEntry>;
  deleteLog: (id: string) => Promise<void>;
  saveTodayPlan: (items: PlanItem[], source: 'auto' | 'user') => Promise<void>;
  replanToday: (withHabits?: Habit[], withExtras?: DayExtras, withBlocks?: FixedBlock[]) => Promise<void>; // rebuild today's plan (a new 'auto' version)
  savePlanFor: (day: string, items: PlanItem[]) => Promise<void>; // e.g. tomorrow, from History's "Reuse"; needs internet
  startTimer: (habitId: string) => Promise<void>;
  stopTimer: () => Promise<ActiveTimer | null>;
  addStarterHabits: () => Promise<void>;
  setHabits: (h: Habit[]) => void;
  // Habit and fixed-time writes. Like logs, they show at once and go through the outbox, so they work offline.
  saveHabits: (list: HabitDraft[]) => Promise<Habit[]>;        // new ones (no id) get an id made on the phone
  archiveHabit: (h: Habit) => Promise<void>;                    // hidden, never deleted: old logs still make sense
  saveBlock: (b: BlockDraft) => Promise<FixedBlock[]>;          // returns the new list of fixed times
  deleteBlock: (id: string) => Promise<FixedBlock[]>;
  setBlocks: (b: FixedBlock[]) => void;
  setProfile: (p: Profile) => void;
  saveCheckin: (energy: Energy, useMini: boolean) => Promise<void>;
  finishSetup: (result: SetupResult) => Promise<void>;
  addSticker: (s: Sticker) => Promise<void>;
  removeSticker: (s: Sticker) => Promise<void>;
  tagSticker: (s: Sticker, season: number | null) => Promise<void>;
  // Set by the Extras provider (src/state/Extras.tsx):
  dayExtras: DayExtras | null;            // today's calendar events + mode; null = not loaded yet
  setDayExtras: (x: DayExtras) => void;
  savedDays: Set<string>;                 // Break day passes + mode days: they keep streaks alive
  setSavedDays: (d: Set<string>) => void;
}

const AppContext = createContext<AppValue | null>(null);

export function AppDataProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [blocks, setBlocks] = useState<FixedBlock[]>([]);
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [todayPlan, setTodayPlan] = useState<DayPlan | null>(null);
  const [pending, setPending] = useState(0);
  const [timer, setTimer] = useState<ActiveTimer | null>(null);
  const [checkin, setCheckin] = useState<Checkin | null>(null);
  const [stickers, setStickers] = useState<Sticker[]>([]);
  const [stickerLinks, setStickerLinks] = useState<Record<string, string>>({});
  const [dayExtras, setDayExtras] = useState<DayExtras | null>(null);
  const [savedDays, setSavedDays] = useState<Set<string>>(() => new Set());
  const { celebrate, toast } = useFeedback();

  const refresh = useCallback(async () => {
    try {
      await flush(); // send anything waiting first, so what we read back includes it
      const today = dayKey();
      const [p, h, b, l, plan, c, st] = await Promise.all([
        api.fetchProfile(), api.fetchHabits(), api.fetchBlocks(), api.fetchRecentLogs(), api.fetchLatestPlan(today),
        api.fetchCheckin(today), api.fetchStickers(),
      ]);
      if (p) setSoundsOn(p.sounds);
      setProfile(p); setHabits(h); setBlocks(b); setLogs(l); setTodayPlan(plan); setCheckin(c); setStickers(st);
      setError(null);
      // Fresh signed links each refresh (they expire after a day). A failure here only hides images.
      stickerApi.signedLinks(st.map((x) => x.path)).then(setStickerLinks).catch(() => {});
    } catch (e) {
      setError(friendlyError(e, 'Could not load your data'));
    } finally {
      setPending(await pendingCount());
      setReady(true);
    }
  }, []);

  // Load once, restore a running timer, and refresh whenever the app comes back to the front.
  useEffect(() => {
    void refresh();
    AsyncStorage.getItem(TIMER_KEY).then((raw) => raw && setTimer(JSON.parse(raw))).catch(() => {});
    const sub = AppState.addEventListener('change', (s) => { if (s === 'active') void refresh(); });
    return () => sub.remove();
  }, [refresh]);

  const habitsById = useMemo(() => Object.fromEntries(habits.map((h) => [h.id, h])), [habits]);
  // Travel mode: every habit with a mini version runs as its mini (same rule as a Drained check-in).
  const todayItems = useMemo(() => {
    const travel = dayExtras?.mode === 'travel' ? { day: dayKey(), energy: 'drained' as const, useMini: true } : null;
    return effectiveItems(todayPlan?.items ?? [], habitsById, travel ?? checkin);
  }, [todayPlan, habitsById, checkin, dayExtras]);

  // The fun part of logging: a ding, or confetti when the day is done, a streak
  // milestone or a new badge. Screens still show their own toast ("Guitar logged").
  const cheer = useCallback((entry: LogEntry) => {
    const all = [...logs, entry];
    const effect = logCelebration(all, entry, todayItems.map((i) => i.habitId), savedDays, dayKey(), habits.find((h) => h.id === entry.habitId)?.name);
    celebrate(effect.kind);
    if (effect.message) setTimeout(() => toast(effect.message!), 2400); // after the screen's own toast
  }, [logs, todayItems, savedDays, celebrate, toast, habits]);

  const logHabit = useCallback(async (input: NewLog) => {
    const today = input.day ?? dayKey();
    const firstOfDay = !logs.some((l) => l.logDate === today);
    const entry: LogEntry = {
      id: input.id ?? Crypto.randomUUID(),
      habitId: input.habitId,
      logDate: today,
      loggedAt: (input.at ?? new Date()).toISOString(),
      amount: input.amount ?? null,
      durationSec: input.durationSec ?? null,
      note: input.note?.trim() || null,
      cups: cupsForLog({ firstOfDay, habitStreak: currentStreak(logs, input.habitId, today, savedDays), timed: !!input.durationSec, mini: !!input.mini }),
      source: input.source ?? 'manual',
      isMini: !!input.mini,
    };
    setLogs((prev) => [...prev, entry]); // optimistic: show it right away
    if (!input.quiet) cheer(entry);
    await enqueue({ kind: 'log', log: entry });
    setPending(await pendingCount());
    return entry;
  }, [logs, savedDays, cheer]);

  const deleteLog = useCallback(async (id: string) => {
    setLogs((prev) => prev.filter((l) => l.id !== id));
    await enqueue({ kind: 'deleteLog', id });
    setPending(await pendingCount());
  }, []);

  const saveTodayPlan = useCallback(async (items: PlanItem[], source: 'auto' | 'user') => {
    const plan: DayPlan = {
      id: `local-${Date.now()}`,
      planDate: dayKey(),
      version: (todayPlan?.version ?? 0) + 1, // never overwrite: always the next version
      source,
      items,
      createdAt: new Date().toISOString(),
    };
    setTodayPlan(plan);
    await enqueue({ kind: 'plan', planDate: plan.planDate, version: plan.version, source, items });
    setPending(await pendingCount());
  }, [todayPlan]);

  // Rebuild today's plan, e.g. after a habit changed. Pass the new habit list
  // when calling right after setHabits (state updates only on the next render).
  const replanToday = useCallback(async (withHabits?: Habit[], withExtras?: DayExtras, withBlocks?: FixedBlock[]) => {
    if (!profile) return;
    const { items } = buildDayPlan(withHabits ?? habits, profile, withBlocks ?? blocks, dayKey(), withExtras ?? dayExtras ?? {});
    await saveTodayPlan(items, 'auto');
  }, [profile, habits, blocks, saveTodayPlan, dayExtras]);

  // A plan for another day (History → "Reuse for tomorrow"). Asks the server for that
  // day's latest version first, so the new one never collides with an existing version.
  const savePlanFor = useCallback(async (day: string, items: PlanItem[]) => {
    if (day === dayKey()) return saveTodayPlan(items, 'user');
    const existing = await api.fetchPlanVersions(day); // throws when offline: the caller says so
    const version = (existing.at(-1)?.version ?? 0) + 1;
    await enqueue({ kind: 'plan', planDate: day, version, source: 'user', items });
    setPending(await pendingCount());
  }, [saveTodayPlan]);

  // First open of the day with habits but no plan yet: write version 1 automatically.
  useEffect(() => {
    // Waits for dayExtras so the first plan already avoids calendar events and follows the mode.
    if (!ready || todayPlan || !profile || habits.length === 0 || !dayExtras) return;
    const { items } = buildDayPlan(habits, profile, blocks, dayKey(), dayExtras);
    void saveTodayPlan(items, 'auto');
  }, [ready, todayPlan, profile, habits, blocks, saveTodayPlan, dayExtras]);

  const startTimer = useCallback(async (habitId: string) => {
    const t = { habitId, startedAt: Date.now() };
    setTimer(t);
    await AsyncStorage.setItem(TIMER_KEY, JSON.stringify(t)); // survives closing the app
  }, []);

  const stopTimer = useCallback(async () => {
    const t = timer;
    setTimer(null);
    await AsyncStorage.removeItem(TIMER_KEY);
    return t;
  }, [timer]);

  // Habits: shown at once, then queued. Upsert on the id, so sending twice just rewrites the same row.
  const saveHabits = useCallback(async (list: HabitDraft[]) => {
    const saved: Habit[] = list.map((h) => ({ ...h, id: h.id ?? Crypto.randomUUID() }));
    setHabits((prev) => {
      // A Map keeps the order: edited habits stay where they were, new ones go at the end.
      const byId = new Map(prev.map((h) => [h.id, h]));
      for (const h of saved) byId.set(h.id, h);
      return [...byId.values()];
    });
    for (const h of saved) await enqueue({ kind: 'upsert', table: 'habits', row: fromHabit(h), onConflict: 'id' });
    setPending(await pendingCount());
    return saved;
  }, []);

  const archiveHabit = useCallback(async (h: Habit) => {
    setHabits((prev) => prev.filter((x) => x.id !== h.id));
    // The whole row is sent (not just archived: true) because an upsert must be a valid new row too.
    await enqueue({ kind: 'upsert', table: 'habits', row: { ...fromHabit(h), archived: true }, onConflict: 'id' });
    setPending(await pendingCount());
  }, []);

  const saveBlock = useCallback(async (b: BlockDraft) => {
    const block: FixedBlock = { ...b, id: b.id ?? Crypto.randomUUID() };
    const next = [...blocks.filter((x) => x.id !== block.id), block].sort((x, y) => x.startTime.localeCompare(y.startTime));
    setBlocks(next);
    await enqueue({ kind: 'upsert', table: 'fixed_blocks', row: fromBlock(block), onConflict: 'id' });
    setPending(await pendingCount());
    return next;
  }, [blocks]);

  const deleteBlock = useCallback(async (id: string) => {
    const next = blocks.filter((x) => x.id !== id);
    setBlocks(next);
    await enqueue({ kind: 'delete', table: 'fixed_blocks', id });
    setPending(await pendingCount());
    return next;
  }, [blocks]);

  const addStarterHabits = useCallback(async () => {
    await saveHabits(STARTER_HABITS.map((h, i) => ({ ...h, sortOrder: i, priority: false })));
  }, [saveHabits]);

  // Morning check-in: saved through the outbox (works offline). The plan itself
  // is not changed: `todayItems` works out the MINI switch from this row.
  const saveCheckin = useCallback(async (energy: Energy, useMini: boolean) => {
    const day = dayKey();
    setCheckin({ day, energy, useMini });
    await enqueue({ kind: 'checkin', day, energy, useMini });
    setPending(await pendingCount());
  }, []);

  // Setup quiz: save profile, the college/work block and the habits, then
  // rebuild today's plan from the new answers (a new version, never an overwrite).
  const finishSetup = useCallback(async (result: SetupResult) => {
    if (result.block) await api.saveBlock(result.block);
    for (const h of result.habits) await api.saveHabit(h);
    await api.updateProfile(result.profile);
    const freshBlocks = await api.fetchBlocks();
    setProfile(result.profile); setHabits(result.habits); setBlocks(freshBlocks);
    if (result.habits.length) {
      const { items } = buildDayPlan(result.habits, result.profile, freshBlocks, dayKey(), dayExtras ?? {});
      await saveTodayPlan(items, 'auto');
    }
  }, [saveTodayPlan, dayExtras]);

  const addSticker = useCallback(async (st: Sticker) => {
    setStickers((prev) => [...prev, st]);
    const links = await stickerApi.signedLinks([st.path]);
    setStickerLinks((prev) => ({ ...prev, ...links }));
  }, []);

  const removeSticker = useCallback(async (st: Sticker) => {
    await stickerApi.deleteSticker(st);
    setStickers((prev) => prev.filter((x) => x.id !== st.id));
  }, []);

  const tagSticker = useCallback(async (st: Sticker, season: number | null) => {
    await stickerApi.setStickerSeason(st.id, season);
    setStickers((prev) => prev.map((x) => (x.id === st.id ? { ...x, season } : x)));
  }, []);

  const value: AppValue = {
    ready, error, profile, habits, habitsById, blocks, logs, todayPlan, todayItems, pending, timer, checkin, stickers, stickerLinks,
    refresh, logHabit, deleteLog, saveTodayPlan, replanToday, savePlanFor, startTimer, stopTimer, addStarterHabits,
    setHabits, setBlocks, saveHabits, archiveHabit, saveBlock, deleteBlock, setProfile, saveCheckin, finishSetup, addSticker, removeSticker, tagSticker,
    dayExtras, setDayExtras, savedDays, setSavedDays,
  };
  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

/** Use inside any screen: const { habits, logHabit } = useApp(); */
export function useApp(): AppValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside <AppDataProvider>');
  return ctx;
}
