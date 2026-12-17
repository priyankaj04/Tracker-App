// State for Phase 3 part 2: Café, modes + calendar, goals, progress photos and
// internship prep. Screens call useExtras().
//
// Same pattern as Money.tsx: change the screen first (optimistic), then put the
// write in the outbox. Photo uploads are the exception (a whole file needs internet).
//
// It also feeds two things back into AppData:
//   setDayExtras  today's calendar events + mode, so the planner avoids them
//   setSavedDays  Break day passes + mode days, so streaks run through them
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as ex from '../data/extras';
import { fromApplication, fromLifeGoal, fromMode } from '../data/mappers';
import { enqueue } from '../data/queue';
import { dayKey } from '../lib/time';
import type { Application, Difficulty, DsaProblem, Goal, Mode, ModeKind, ProgressPhoto, Project, Purchase, Reward } from '../lib/types';
import { BREAK_PASS_COST, BREAK_PASS_NAME, breakPassDay, cupBalance, savedDays as toSavedDays } from '../logic/cafe';
import { savingsCups } from '../logic/money';
import { totalCups } from '../logic/rewards';
import { useApp } from './AppData';
import { useMoney } from './Money';

interface ExtrasValue {
  ready: boolean;
  missing: string | null;            // set until 3_more.sql has been run
  // Café
  rewards: Reward[];
  purchases: Purchase[];
  freezes: string[];
  earned: number;                    // all cups ever earned (logs + savings)
  balance: number;                   // what you can spend
  dayCounts: Record<string, number>; // days logged per habit, all time (badges)
  passDay: string | null;            // the missed day a Break day pass would save
  addReward: (name: string, cost: number) => Promise<void>;
  removeReward: (id: string) => Promise<void>;
  buy: (r: Reward) => Promise<boolean>;
  buyBreakPass: () => Promise<string | null>;
  // Modes + calendar
  modes: Mode[];
  todayMode: ModeKind | null;
  events: ex.CalEvent[];             // next 14 days from the phone calendar (if turned on)
  saveMode: (m: Omit<Mode, 'id'> & { id?: string }) => Promise<void>;
  deleteMode: (id: string) => Promise<void>;
  setUseCalendar: (on: boolean) => Promise<boolean>;
  // Goals
  goals: Goal[];
  saveGoal: (g: Omit<Goal, 'id'> & { id?: string }) => Promise<void>;
  deleteGoal: (id: string) => Promise<void>;
  // Progress gallery
  photos: ProgressPhoto[];
  photoLinks: Record<string, string>;
  addPhoto: (habitId: string | null, caption: string | null) => Promise<ProgressPhoto | null>;
  deletePhoto: (p: ProgressPhoto) => Promise<void>;
  // Internship prep
  dsa: DsaProblem[];
  projects: Project[];
  applications: Application[];
  addProblem: (d: Difficulty) => Promise<void>;
  undoProblem: () => Promise<void>;
  saveProject: (p: Omit<Project, 'id'> & { id?: string }) => Promise<void>;
  deleteProject: (id: string) => Promise<void>;
  saveApplication: (a: Omit<Application, 'id'> & { id?: string }) => Promise<void>;
  deleteApplication: (id: string) => Promise<void>;
  setDsaTarget: (n: number) => Promise<void>;
  refresh: () => Promise<void>;
}

const Ctx = createContext<ExtrasValue | null>(null);
const id = () => Crypto.randomUUID();

export function ExtrasProvider({ children }: { children: ReactNode }) {
  const { profile, setProfile, logs, setDayExtras, setSavedDays } = useApp();
  const { goals: savings } = useMoney();
  const [ready, setReady] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  const [rewards, setRewards] = useState<Reward[]>([]);
  const [purchases, setPurchases] = useState<Purchase[]>([]);
  const [freezes, setFreezes] = useState<string[]>([]);
  const [cupTotal, setCupTotal] = useState<number | null>(null);
  const [dayCounts, setDayCounts] = useState<Record<string, number>>({});
  const [modes, setModes] = useState<Mode[]>([]);
  const [events, setEvents] = useState<ex.CalEvent[]>([]);
  const [goals, setGoals] = useState<Goal[]>([]);
  const [photos, setPhotos] = useState<ProgressPhoto[]>([]);
  const [photoLinks, setPhotoLinks] = useState<Record<string, string>>({});
  const [dsa, setDsa] = useState<DsaProblem[]>([]);
  const [projects, setProjects] = useState<Project[]>([]);
  const [applications, setApplications] = useState<Application[]>([]);
  const useCalendar = !!profile?.useCalendar;

  const refresh = useCallback(async () => {
    // allSettled: one missing table must not hide everything else.
    const r = await Promise.allSettled([
      ex.fetchRewards(), ex.fetchPurchases(), ex.fetchFreezes(), ex.fetchCupTotal(), ex.fetchHabitDayCounts(),
      ex.fetchModes(), ex.fetchLifeGoals(), ex.fetchPhotos(), ex.fetchDsa(), ex.fetchProjects(), ex.fetchApplications(),
    ] as const);
    if (r[0].status === 'fulfilled') setRewards(r[0].value);
    if (r[1].status === 'fulfilled') setPurchases(r[1].value);
    if (r[2].status === 'fulfilled') setFreezes(r[2].value);
    if (r[3].status === 'fulfilled') setCupTotal(r[3].value);
    if (r[4].status === 'fulfilled') setDayCounts(r[4].value);
    if (r[5].status === 'fulfilled') setModes(r[5].value);
    if (r[6].status === 'fulfilled') setGoals(r[6].value);
    if (r[7].status === 'fulfilled') {
      setPhotos(r[7].value);
      ex.photoLinks(r[7].value.map((p) => p.path)).then(setPhotoLinks).catch(() => {});
    }
    if (r[8].status === 'fulfilled') setDsa(r[8].value);
    if (r[9].status === 'fulfilled') setProjects(r[9].value);
    if (r[10].status === 'fulfilled') setApplications(r[10].value);
    const failed = r.find((x): x is PromiseRejectedResult => x.status === 'rejected');
    const msg = failed ? String(failed.reason?.message ?? failed.reason) : null;
    setMissing(msg && /does not exist|schema cache|Could not find/i.test(msg) ? msg : null);
    setReady(true);
  }, []);

  useEffect(() => {
    // refresh() sets state only after its network calls finish.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void refresh(); });
    return () => sub.remove();
  }, [refresh]);

  // Phone calendar: next 14 days, re-read when the app comes back to the front.
  useEffect(() => {
    let alive = true;
    const load = () => (useCalendar ? ex.calendarEvents(dayKey(), 14) : Promise.resolve([]))
      .then((e) => { if (alive) setEvents(e); })
      .catch(() => { if (alive) setEvents([]); });
    void load();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void load(); });
    return () => { alive = false; sub.remove(); };
  }, [useCalendar]);

  const today = dayKey();
  const todayMode = useMemo(() => modes.filter((m) => m.fromDay <= today && m.toDay >= today).at(-1)?.kind ?? null, [modes, today]);

  // Tell the planner about today's events and mode (only once both are known).
  useEffect(() => {
    if (!ready) return;
    setDayExtras({ events: ex.eventSpans(events, today), mode: todayMode });
  }, [ready, events, today, todayMode, setDayExtras]);

  const saved = useMemo(() => toSavedDays(freezes, modes), [freezes, modes]);
  useEffect(() => { setSavedDays(saved); }, [saved, setSavedDays]);

  const earned = (cupTotal ?? totalCups(logs)) + savings.reduce((s, g) => s + savingsCups(g.saved), 0);
  const balance = cupBalance(earned, purchases);
  const passDay = breakPassDay(logs, saved, profile?.createdAt?.slice(0, 10) ?? null, today);

  // ---------------- Café
  const addReward = useCallback(async (name: string, cost: number) => {
    const r: Reward = { id: id(), name, cost };
    setRewards((p) => [...p, r].sort((a, b) => a.cost - b.cost));
    await enqueue({ kind: 'upsert', table: 'rewards', row: { id: r.id, name, cost }, onConflict: 'id' });
  }, []);
  const removeReward = useCallback(async (rid: string) => {
    setRewards((p) => p.filter((r) => r.id !== rid));
    await enqueue({ kind: 'upsert', table: 'rewards', row: { id: rid, archived: true }, onConflict: 'id' });
  }, []);
  const record = useCallback(async (p: Purchase) => {
    setPurchases((prev) => [p, ...prev]);
    await enqueue({ kind: 'upsert', table: 'purchases', row: { id: p.id, reward_id: p.rewardId, name: p.name, cups: p.cups, kind: p.kind }, onConflict: 'id' });
  }, []);
  const buy = useCallback(async (r: Reward) => {
    if (balance < r.cost) return false;
    await record({ id: id(), rewardId: r.id, name: r.name, cups: r.cost, kind: 'treat', createdAt: new Date().toISOString() });
    return true;
  }, [balance, record]);
  const buyBreakPass = useCallback(async () => {
    if (balance < BREAK_PASS_COST || !passDay) return null;
    const p: Purchase = { id: id(), rewardId: null, name: BREAK_PASS_NAME, cups: BREAK_PASS_COST, kind: 'pass', createdAt: new Date().toISOString() };
    await record(p);
    setFreezes((f) => [...f, passDay]);
    await enqueue({ kind: 'upsert', table: 'streak_freezes', row: { day: passDay, purchase_id: p.id }, onConflict: 'user_id,day' });
    return passDay;
  }, [balance, passDay, record]);

  // ---------------- Modes + calendar
  const saveMode = useCallback(async (m: Omit<Mode, 'id'> & { id?: string }) => {
    const full: Mode = { ...m, id: m.id ?? id() };
    setModes((p) => [...p.filter((x) => x.id !== full.id), full].sort((a, b) => a.fromDay.localeCompare(b.fromDay)));
    await enqueue({ kind: 'upsert', table: 'modes', row: fromMode(full), onConflict: 'id' });
  }, []);
  const deleteMode = useCallback(async (mid: string) => {
    setModes((p) => p.filter((x) => x.id !== mid));
    await enqueue({ kind: 'delete', table: 'modes', id: mid });
  }, []);
  const setUseCalendar = useCallback(async (on: boolean) => {
    if (!profile) return false;
    if (on && !(await ex.askCalendar())) return false;
    await ex.updateProfileFields(profile.id, { use_calendar: on }); // throws until 3_more.sql runs
    setProfile({ ...profile, useCalendar: on });
    return true;
  }, [profile, setProfile]);
  const setDsaTarget = useCallback(async (n: number) => {
    if (!profile) return;
    await ex.updateProfileFields(profile.id, { dsa_weekly_target: n });
    setProfile({ ...profile, dsaWeeklyTarget: n });
  }, [profile, setProfile]);

  // ---------------- Goals
  const saveGoal = useCallback(async (g: Omit<Goal, 'id'> & { id?: string }) => {
    const full: Goal = { ...g, id: g.id ?? id() };
    setGoals((p) => (p.some((x) => x.id === full.id) ? p.map((x) => (x.id === full.id ? full : x)) : [...p, full]));
    await enqueue({ kind: 'upsert', table: 'goals', row: fromLifeGoal(full), onConflict: 'id' });
  }, []);
  const deleteGoal = useCallback(async (gid: string) => {
    setGoals((p) => p.filter((x) => x.id !== gid));
    await enqueue({ kind: 'delete', table: 'goals', id: gid });
  }, []);

  // ---------------- Progress photos (need internet)
  const addPhoto = useCallback(async (habitId: string | null, caption: string | null) => {
    const p = await ex.addProgressPhoto(habitId, caption, dayKey());
    if (!p) return null;
    setPhotos((prev) => [...prev, p]);
    const links = await ex.photoLinks([p.path]).catch(() => ({}));
    setPhotoLinks((prev) => ({ ...prev, ...links }));
    return p;
  }, []);
  const deletePhoto = useCallback(async (p: ProgressPhoto) => {
    await ex.deleteProgressPhoto(p);
    setPhotos((prev) => prev.filter((x) => x.id !== p.id));
  }, []);

  // ---------------- Internship
  const addProblem = useCallback(async (difficulty: Difficulty) => {
    const p: DsaProblem = { id: id(), difficulty, solvedOn: dayKey() };
    setDsa((prev) => [...prev, p]);
    await enqueue({ kind: 'upsert', table: 'dsa_problems', row: { id: p.id, difficulty, solved_on: p.solvedOn }, onConflict: 'id' });
  }, []);
  const undoProblem = useCallback(async () => {
    const last = dsa.at(-1);
    if (!last) return;
    setDsa((prev) => prev.filter((x) => x.id !== last.id));
    await enqueue({ kind: 'delete', table: 'dsa_problems', id: last.id });
  }, [dsa]);
  const saveProject = useCallback(async (p: Omit<Project, 'id'> & { id?: string }) => {
    const full: Project = { ...p, id: p.id ?? id() };
    setProjects((prev) => (prev.some((x) => x.id === full.id) ? prev.map((x) => (x.id === full.id ? full : x)) : [...prev, full]));
    await enqueue({ kind: 'upsert', table: 'projects', row: { id: full.id, name: full.name, progress: full.progress }, onConflict: 'id' });
  }, []);
  const deleteProject = useCallback(async (pid: string) => {
    setProjects((prev) => prev.filter((x) => x.id !== pid));
    await enqueue({ kind: 'delete', table: 'projects', id: pid });
  }, []);
  const saveApplication = useCallback(async (a: Omit<Application, 'id'> & { id?: string }) => {
    const full: Application = { ...a, id: a.id ?? id() };
    setApplications((prev) => [full, ...prev.filter((x) => x.id !== full.id)].sort((x, y) => y.stageDate.localeCompare(x.stageDate)));
    await enqueue({ kind: 'upsert', table: 'applications', row: fromApplication(full), onConflict: 'id' });
  }, []);
  const deleteApplication = useCallback(async (aid: string) => {
    setApplications((prev) => prev.filter((x) => x.id !== aid));
    await enqueue({ kind: 'delete', table: 'applications', id: aid });
  }, []);

  const value: ExtrasValue = {
    ready, missing, rewards, purchases, freezes, earned, balance, dayCounts, passDay, addReward, removeReward, buy, buyBreakPass,
    modes, todayMode, events, saveMode, deleteMode, setUseCalendar, goals, saveGoal, deleteGoal,
    photos, photoLinks, addPhoto, deletePhoto, dsa, projects, applications, addProblem, undoProblem,
    saveProject, deleteProject, saveApplication, deleteApplication, setDsaTarget, refresh,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useExtras(): ExtrasValue {
  const v = useContext(Ctx);
  if (!v) throw new Error('useExtras must be used inside <ExtrasProvider>');
  return v;
}
