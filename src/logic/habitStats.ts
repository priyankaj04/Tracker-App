// One habit's own analytics page (app/habit/[habitId].tsx): totals, day and week
// charts, which weekdays and times you do it, how often planned days get skipped.
// Pure functions, tested in scripts/test-logic.ts.
import { addDays, daysBetween, parseDay } from '../lib/time';
import type { DayPlan, Habit, LogEntry } from '../lib/types';
import { mondayOf } from './insights';
import { logMinutes } from './stats';

/**
 * What a habit is measured in. Timed habits (or ones counted in minutes) → hours;
 * amount habits (steps, kg, reps) → their unit; tap habits → times done.
 */
export function habitMeasure(habit: Habit, logs: LogEntry[]): 'minutes' | 'amount' | 'count' {
  if (habit.unit === 'min' || habit.logType === 'timer' || logs.some((l) => l.habitId === habit.id && l.durationSec)) return 'minutes';
  if (habit.logType === 'amount') return 'amount';
  return 'count';
}

/** One log's value in the habit's measure (minutes, the amount, or 1). */
export function logValue(l: LogEntry, habit: Habit, measure: 'minutes' | 'amount' | 'count'): number {
  if (measure === 'minutes') return logMinutes(l, habit);
  if (measure === 'amount') return l.amount ?? 0;
  return 1;
}

const mine = (logs: LogEntry[], id: string) => logs.filter((l) => l.habitId === id);

/** Value per day for the last `days` days, oldest first (days with no log are 0). */
export function dailySeries(logs: LogEntry[], habit: Habit, today: string, days: number) {
  const measure = habitMeasure(habit, logs);
  const by = new Map<string, number>();
  for (const l of mine(logs, habit.id)) by.set(l.logDate, (by.get(l.logDate) ?? 0) + logValue(l, habit, measure));
  const out: { day: string; value: number }[] = [];
  for (let i = days - 1; i >= 0; i--) { const day = addDays(today, -i); out.push({ day, value: by.get(day) ?? 0 }); }
  return out;
}

/** Value and active days per week (weeks start Monday) for the last `weeks` weeks, oldest first. */
export function weeklySeries(logs: LogEntry[], habit: Habit, today: string, weeks: number) {
  const measure = habitMeasure(habit, logs);
  const thisWeek = mondayOf(today);
  const out: { week: string; value: number; days: number }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const week = addDays(thisWeek, -7 * i);
    const end = addDays(week, 6);
    const inWeek = mine(logs, habit.id).filter((l) => l.logDate >= week && l.logDate <= end);
    out.push({ week, value: inWeek.reduce((s, l) => s + logValue(l, habit, measure), 0), days: new Set(inWeek.map((l) => l.logDate)).size });
  }
  return out;
}

/**
 * Headline numbers: total, sessions, average per session, and how many days a week you
 * actually did it over the last 4 full-or-current weeks (vs the habit's target).
 */
export function habitTotals(logs: LogEntry[], habit: Habit, today: string) {
  const measure = habitMeasure(habit, logs);
  const all = mine(logs, habit.id);
  const total = all.reduce((s, l) => s + logValue(l, habit, measure), 0);
  const first = all.map((l) => l.logDate).sort()[0] ?? null;
  const recent = weeklySeries(logs, habit, today, 4);
  const daysPerWeek = Math.round((recent.reduce((s, w) => s + w.days, 0) / 4) * 10) / 10;
  return {
    measure,
    total,
    sessions: all.length,
    perSession: all.length ? total / all.length : 0,
    activeDays: new Set(all.map((l) => l.logDate)).size,
    daysPerWeek,
    target: habit.daysPerWeek,
    since: first,
    daysSince: first ? daysBetween(first, today) + 1 : 0,
  };
}

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

/** Days done per weekday (Mon first). */
export function weekdayCounts(logs: LogEntry[], habitId: string): { label: string; days: number }[] {
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (const day of new Set(mine(logs, habitId).map((l) => l.logDate))) counts[(parseDay(day).getDay() + 6) % 7] += 1;
  return WEEKDAYS.map((label, i) => ({ label, days: counts[i] }));
}

/**
 * When in the day you usually do it, from each log's time. `minuteOf` turns the ISO
 * time into minutes after local midnight (passed in, so this stays free of the clock).
 */
export function timeOfDay(logs: LogEntry[], habitId: string, minuteOf: (iso: string) => number): { label: string; count: number }[] {
  const slots = [
    { label: 'Morning', from: 5 * 60, to: 12 * 60 },
    { label: 'Afternoon', from: 12 * 60, to: 17 * 60 },
    { label: 'Evening', from: 17 * 60, to: 21 * 60 },
    { label: 'Night', from: 21 * 60, to: 29 * 60 }, // 9 PM → 5 AM
  ];
  const counts = slots.map(() => 0);
  for (const l of mine(logs, habitId)) {
    const m = minuteOf(l.loggedAt);
    const mm = m < 5 * 60 ? m + 24 * 60 : m;
    const i = slots.findIndex((s) => mm >= s.from && mm < s.to);
    if (i >= 0) counts[i] += 1;
  }
  return slots.map((s, i) => ({ label: s.label, count: counts[i] }));
}

/** Planned days (from saved plans, before today) and how many of them it was done. */
export function plannedDone(plans: DayPlan[], logs: LogEntry[], habitId: string, today: string) {
  const latest = new Map<string, DayPlan>();
  for (const p of plans) {
    const prev = latest.get(p.planDate);
    if (!prev || p.version > prev.version) latest.set(p.planDate, p);
  }
  const done = new Set(mine(logs, habitId).map((l) => l.logDate));
  let planned = 0;
  let kept = 0;
  for (const [day, p] of latest) {
    if (day >= today || !p.items.some((i) => i.habitId === habitId)) continue;
    planned += 1;
    if (done.has(day)) kept += 1;
  }
  return { planned, kept, skipped: planned - kept, percent: planned ? Math.round((kept / planned) * 100) : null };
}
