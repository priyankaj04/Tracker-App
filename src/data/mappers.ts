// Convert between database rows (snake_case) and app objects (camelCase).
// Keeping this in one place means a renamed column is a one-line fix.
import type { CreditEvent, CreditKind, CreditProvider, Application, DsaProblem, Goal, Mode, ProgressPhoto, Project, Purchase, Reward, Budget, Checkin, DayPlan, FixedBlock, Habit, LogEntry, Profile, SavingsGoal, Sticker, SubCycle, Subscription, Transaction, TxnKind } from '../lib/types';

/* eslint-disable @typescript-eslint/no-explicit-any */
type Row = Record<string, any>;

const hhmm = (t: string | null) => (t ? t.slice(0, 5) : null); // "07:00:00" → "07:00"

export const toProfile = (r: Row): Profile => ({
  id: r.id, displayName: r.display_name, wakeTime: hhmm(r.wake_time)!, sleepTime: hhmm(r.sleep_time)!,
  weekendWakeTime: hhmm(r.weekend_wake_time ?? null), goals: r.goals ?? null,
  targetWeight: r.target_weight == null ? null : Number(r.target_weight), onboarded: !!r.onboarded,
  createdAt: r.created_at ?? null, sounds: r.sounds ?? true, useCalendar: r.use_calendar ?? false,
  dsaWeeklyTarget: r.dsa_weekly_target ?? 15, auto: r.auto ?? {},
});

export const fromProfile = (p: Profile): Row => ({
  display_name: p.displayName, wake_time: p.wakeTime, sleep_time: p.sleepTime,
  weekend_wake_time: p.weekendWakeTime, goals: p.goals, target_weight: p.targetWeight, onboarded: p.onboarded,
});

export const toHabit = (r: Row): Habit => ({
  id: r.id, name: r.name, logType: r.log_type, unit: r.unit,
  goalAmount: r.goal_amount === null ? null : Number(r.goal_amount),
  daysPerWeek: r.days_per_week, coach: r.coach, preferredTime: hhmm(r.preferred_time),
  durationMin: r.duration_min, miniVersion: r.mini_version, sortOrder: r.sort_order, priority: !!r.priority,
});

export const fromHabit = (h: Omit<Habit, 'id'> & { id?: string }): Row => ({
  ...(h.id ? { id: h.id } : {}),
  name: h.name, log_type: h.logType, unit: h.unit, goal_amount: h.goalAmount,
  days_per_week: h.daysPerWeek, coach: h.coach, preferred_time: h.preferredTime,
  duration_min: h.durationMin, mini_version: h.miniVersion, sort_order: h.sortOrder, priority: h.priority,
});

export const fromBlock = (b: FixedBlock): Row => ({
  id: b.id, label: b.label, weekdays: b.weekdays, start_time: b.startTime, end_time: b.endTime,
});

export const toBlock = (r: Row): FixedBlock => ({
  id: r.id, label: r.label, weekdays: r.weekdays, startTime: hhmm(r.start_time)!, endTime: hhmm(r.end_time)!,
});

export const toPlan = (r: Row): DayPlan => ({
  id: r.id, planDate: r.plan_date, version: r.version, source: r.source, items: r.items ?? [], createdAt: r.created_at,
});

export const toLog = (r: Row): LogEntry => ({
  id: r.id, habitId: r.habit_id, logDate: r.log_date, loggedAt: r.logged_at,
  amount: r.amount === null ? null : Number(r.amount), durationSec: r.duration_sec,
  note: r.note, cups: r.cups, source: r.source, isMini: !!r.is_mini,
});

export const fromLog = (l: LogEntry): Row => ({
  id: l.id, habit_id: l.habitId, log_date: l.logDate, logged_at: l.loggedAt,
  amount: l.amount, duration_sec: l.durationSec, note: l.note, cups: l.cups, source: l.source, is_mini: l.isMini,
});

export const toCheckin = (r: Row): Checkin => ({ day: r.day, energy: r.energy, useMini: r.use_mini ?? true });

export const toSticker = (r: Row): Sticker => ({
  id: r.id, path: r.path, season: r.season ?? null, title: r.title ?? null, creator: r.creator ?? null,
  license: r.license ?? null, sourceUrl: r.source_url ?? null, createdAt: r.created_at,
});

export const fromSticker = (s: Omit<Sticker, 'createdAt'>): Row => ({
  id: s.id, path: s.path, season: s.season, title: s.title, creator: s.creator, license: s.license, source_url: s.sourceUrl,
});

// ---- Money (Phase 3) ----
// Postgres numeric comes back as a string; Number() turns it into a JS number.
export const toTxn = (r: Row): Transaction => ({
  id: r.id as string, kind: r.kind as TxnKind, amount: Number(r.amount), category: r.category as string,
  note: (r.note as string | null) ?? null, txnDate: r.txn_date as string, source: (r.source as string) ?? 'manual',
});
export const fromTxn = (t: Transaction) => ({
  id: t.id, kind: t.kind, amount: t.amount, category: t.category, note: t.note, txn_date: t.txnDate, source: t.source,
});
export const toBudget = (r: Row): Budget => ({ category: r.category as string, amount: Number(r.amount) });
export const toGoal = (r: Row): SavingsGoal => ({ id: r.id as string, name: r.name as string, target: Number(r.target), saved: Number(r.saved) });
export const fromGoal = (g: SavingsGoal) => ({ id: g.id, name: g.name, target: g.target, saved: g.saved });
export const toSub = (r: Row): Subscription => ({
  id: r.id as string, name: r.name as string, amount: Number(r.amount), cycle: r.cycle as SubCycle, nextDate: r.next_date as string,
});
export const fromSub = (s: Subscription) => ({ id: s.id, name: s.name, amount: s.amount, cycle: s.cycle, next_date: s.nextDate });

// ---- Phase 3 part 2 ----
export const toReward = (r: Row): Reward => ({ id: r.id, name: r.name, cost: r.cost });
export const toPurchase = (r: Row): Purchase => ({ id: r.id, rewardId: r.reward_id, name: r.name, cups: r.cups, kind: r.kind, createdAt: r.created_at });
export const toMode = (r: Row): Mode => ({ id: r.id, kind: r.kind, fromDay: r.from_day, toDay: r.to_day });
export const fromMode = (m: Mode) => ({ id: m.id, kind: m.kind, from_day: m.fromDay, to_day: m.toDay });
export const toLifeGoal = (r: Row): Goal => ({
  id: r.id, kind: r.kind, title: r.title, target: r.target == null ? null : Number(r.target), progress: Number(r.progress ?? 0),
  dueDate: r.due_date ?? null, habitId: r.habit_id ?? null, items: Array.isArray(r.items) ? r.items : [],
});
export const fromLifeGoal = (g: Goal) => ({
  id: g.id, kind: g.kind, title: g.title, target: g.target, progress: g.progress, due_date: g.dueDate, habit_id: g.habitId, items: g.items,
});
export const toPhoto = (r: Row): ProgressPhoto => ({ id: r.id, habitId: r.habit_id, path: r.path, caption: r.caption, takenOn: r.taken_on });
export const toDsa = (r: Row): DsaProblem => ({ id: r.id, difficulty: r.difficulty, solvedOn: r.solved_on });
export const toProject = (r: Row): Project => ({ id: r.id, name: r.name, progress: r.progress });
export const toApplication = (r: Row): Application => ({ id: r.id, company: r.company, role: r.role, stage: r.stage, stageDate: r.stage_date });
export const fromApplication = (a: Application) => ({ id: a.id, company: a.company, role: a.role, stage: a.stage, stage_date: a.stageDate });

export const toCredit = (r: Row): CreditEvent => ({
  id: r.id as string, provider: r.provider as CreditProvider, kind: r.kind as CreditKind, amount: Number(r.amount),
  day: r.event_day as string, dueDay: (r.due_day as string | null) ?? null, merchant: (r.merchant as string | null) ?? null,
  extId: r.ext_id as string, source: (r.source as CreditEvent['source']) ?? 'sms',
});
export const fromCredit = (c: CreditEvent) => ({
  id: c.id, provider: c.provider, kind: c.kind, amount: c.amount, event_day: c.day, due_day: c.dueDay,
  merchant: c.merchant, ext_id: c.extId, source: c.source,
});
