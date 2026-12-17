// Stats tab rules ("The Ratings"), as pure functions. Tested in scripts/test-logic.ts.
// Inputs are the logs and the saved day plans; "today" is always passed in.
import { addDays, parseDay } from '../lib/time';
import type { DayPlan, Habit, LogEntry } from '../lib/types';
import { CUPS_PER_SEASON } from './rewards';

export type Range = 'week' | 'month' | 'season';
export interface Period { from: string; to: string } // inclusive day keys

const pad = (n: number) => String(n).padStart(2, '0');
const firstOfMonth = (day: string) => `${day.slice(0, 7)}-01`;
function lastOfMonth(day: string) {
  const d = parseDay(day);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate())}`;
}

/** The day you crossed into your current season (first day ever if still in season 1). */
export function seasonStart(logs: LogEntry[], today: string): string {
  const byDay = new Map<string, number>();
  for (const l of logs) byDay.set(l.logDate, (byDay.get(l.logDate) ?? 0) + l.cups);
  const days = [...byDay.keys()].sort();
  if (!days.length) return today;
  const total = [...byDay.values()].reduce((a, b) => a + b, 0);
  const threshold = Math.floor(total / CUPS_PER_SEASON) * CUPS_PER_SEASON;
  if (threshold === 0) return days[0];
  let sum = 0;
  for (const d of days) {
    sum += byDay.get(d) ?? 0;
    if (sum >= threshold) return d;
  }
  return days[0];
}

/** This period and the one before it, to compare. */
export function periods(range: Range, today: string, logs: LogEntry[]): { now: Period; before: Period } {
  if (range === 'week') {
    return { now: { from: addDays(today, -6), to: today }, before: { from: addDays(today, -13), to: addDays(today, -7) } };
  }
  if (range === 'month') {
    const from = firstOfMonth(today);
    const prevLast = addDays(from, -1);
    return { now: { from, to: today }, before: { from: firstOfMonth(prevLast), to: prevLast } };
  }
  const from = seasonStart(logs, today);
  const length = Math.max(1, Math.round((parseDay(today).getTime() - parseDay(from).getTime()) / 86400000) + 1);
  return { now: { from, to: today }, before: { from: addDays(from, -length), to: addDays(from, -1) } };
}

const inPeriod = (day: string, p: Period) => day >= p.from && day <= p.to;

/** Planned habits done ÷ planned, using the latest plan version of each day. null = nothing planned. */
export function showedUp(plans: DayPlan[], logs: LogEntry[], p: Period): number | null {
  const done = new Set(logs.filter((l) => inPeriod(l.logDate, p)).map((l) => `${l.logDate}|${l.habitId}`));
  let planned = 0;
  let hit = 0;
  for (const plan of plans) {
    if (!inPeriod(plan.planDate, p)) continue;
    for (const item of plan.items) {
      planned += 1;
      if (done.has(`${plan.planDate}|${item.habitId}`)) hit += 1;
    }
  }
  return planned ? Math.round((hit / planned) * 100) : null;
}

/**
 * Month calendar cells, Monday first. level: -1 = outside the month or in the future,
 * 0 = nothing, 1–3 = how much of the plan was done (or, with no plan, that you logged something).
 */
export function monthCells(plans: DayPlan[], logs: LogEntry[], today: string): { day: string | null; level: number }[] {
  const first = firstOfMonth(today);
  const last = lastOfMonth(today);
  const lead = (parseDay(first).getDay() + 6) % 7; // Monday = 0
  const cells: { day: string | null; level: number }[] = Array.from({ length: lead }, () => ({ day: null, level: -1 }));
  const plansByDay = new Map(plans.map((p) => [p.planDate, p]));
  for (let d = first; d <= last; d = addDays(d, 1)) {
    if (d > today) { cells.push({ day: d, level: -1 }); continue; }
    const doneIds = new Set(logs.filter((l) => l.logDate === d).map((l) => l.habitId));
    const plan = plansByDay.get(d);
    let level = 0;
    if (plan && plan.items.length) {
      const share = plan.items.filter((i) => doneIds.has(i.habitId)).length / plan.items.length;
      level = share === 0 ? (doneIds.size ? 1 : 0) : share <= 1 / 3 ? 1 : share < 1 ? 2 : 3;
    } else if (doneIds.size) {
      level = 1;
    }
    cells.push({ day: d, level });
  }
  while (cells.length % 7) cells.push({ day: null, level: -1 });
  return cells;
}

/** Minutes a log stands for: timer seconds, or the amount when the habit counts minutes. */
export function logMinutes(l: LogEntry, habit: Habit | undefined): number {
  if (l.durationSec) return l.durationSec / 60;
  if (habit?.unit === 'min' && l.amount) return l.amount;
  return 0;
}

/** Hours per habit in the period, biggest first; habits with no time are left out. */
export function hoursByHabit(logs: LogEntry[], habitsById: Record<string, Habit>, p: Period) {
  const mins = new Map<string, number>();
  for (const l of logs) {
    if (!inPeriod(l.logDate, p)) continue;
    const m = logMinutes(l, habitsById[l.habitId]);
    if (m > 0) mins.set(l.habitId, (mins.get(l.habitId) ?? 0) + m);
  }
  return [...mins]
    .filter(([id]) => habitsById[id])
    .map(([habitId, m]) => ({ habitId, hours: Math.round((m / 60) * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours);
}

/** "7–9 AM", "11 AM–1 PM", "8–10 PM" */
export function slotLabel(startHour: number): string {
  const h12 = (h: number) => (h % 12) || 12;
  const ampm = (h: number) => (h % 24 < 12 ? 'AM' : 'PM');
  const end = startHour + 2;
  return ampm(startHour) === ampm(end)
    ? `${h12(startHour)}–${h12(end)} ${ampm(end)}`
    : `${h12(startHour)} ${ampm(startHour)}–${h12(end)} ${ampm(end)}`;
}

/**
 * The 2-hour window (starting on an even hour) where planned habits most often got
 * done that day. Needs at least 3 planned items in the window to count.
 */
export function bestSlot(plans: DayPlan[], logs: LogEntry[], p: Period): { label: string; percent: number } | null {
  const done = new Set(logs.map((l) => `${l.logDate}|${l.habitId}`));
  const tally = new Map<number, { planned: number; hit: number }>();
  for (const plan of plans) {
    if (!inPeriod(plan.planDate, p)) continue;
    for (const item of plan.items) {
      const slot = Math.floor(item.start / 120) * 2;
      const t = tally.get(slot) ?? { planned: 0, hit: 0 };
      t.planned += 1;
      if (done.has(`${plan.planDate}|${item.habitId}`)) t.hit += 1;
      tally.set(slot, t);
    }
  }
  let best: { slot: number; rate: number } | null = null;
  for (const [slot, t] of tally) {
    if (t.planned < 3) continue;
    const rate = t.hit / t.planned;
    if (!best || rate > best.rate || (rate === best.rate && slot < best.slot)) best = { slot, rate };
  }
  return best ? { label: slotLabel(best.slot), percent: Math.round(best.rate * 100) } : null;
}

const WEEKDAY_PLURAL = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

/** The habit most often planned but not done, and the weekday it's usually missed. Past days only. */
export function mostSkipped(plans: DayPlan[], logs: LogEntry[], p: Period, today: string): { habitId: string; weekday: string } | null {
  const done = new Set(logs.map((l) => `${l.logDate}|${l.habitId}`));
  const misses = new Map<string, number[]>(); // habitId → weekdays missed
  for (const plan of plans) {
    if (!inPeriod(plan.planDate, p) || plan.planDate >= today) continue;
    for (const item of plan.items) {
      if (done.has(`${plan.planDate}|${item.habitId}`)) continue;
      const list = misses.get(item.habitId) ?? [];
      list.push(parseDay(plan.planDate).getDay());
      misses.set(item.habitId, list);
    }
  }
  let worst: [string, number[]] | null = null;
  for (const entry of misses) if (!worst || entry[1].length > worst[1].length) worst = entry;
  if (!worst) return null;
  const counts = new Array(7).fill(0);
  for (const d of worst[1]) counts[d] += 1;
  const top = counts.indexOf(Math.max(...counts));
  return { habitId: worst[0], weekday: WEEKDAY_PLURAL[top] };
}
