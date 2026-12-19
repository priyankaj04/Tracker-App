// The one-page Stats screen: goals, health and money for the chosen stretch
// (Week / Month / Season). Pure functions, tested in scripts/test-logic.ts.
import { MONTH_SHORT, addDays, daysBetween, parseDay } from '../lib/time';
import type { Goal, Habit, LogEntry, Transaction } from '../lib/types';
import { earlyLate, predictDay, weightTrend } from './insights';
import type { CategoryTotal } from './money';
import { logMinutes, type Period } from './stats';

const round1 = (n: number) => Math.round(n * 10) / 10;
const round2 = (n: number) => Math.round(n * 100) / 100;
const inPeriod = (day: string, p: Period) => day >= p.from && day <= p.to;
const nice = (day: string) => `${parseDay(day).getDate()} ${MONTH_SHORT[parseDay(day).getMonth()]}`;
const kg = (n: number) => `${round1(n)} kg`;

// ---------------------------------------------------------------- goals

/** Weigh-ins from a kg habit: the latest one per day, oldest first. */
export function weighIns(logs: LogEntry[], habitId: string | null): { day: string; kg: number }[] {
  const byDay = new Map<string, number>();
  for (const l of [...logs].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))) {
    if (l.habitId === habitId && l.amount != null) byDay.set(l.logDate, l.amount);
  }
  return [...byDay].map(([day, v]) => ({ day, kg: v })).sort((a, b) => a.day.localeCompare(b.day));
}

export interface GoalLine { id: string; title: string; fraction: number | null; right: string; line: string }

/** One goal as a bar on Stats: how far along (0–1), a short "2 of 5", and one line of what's next. */
export function goalSummary(goal: Goal, logs: LogEntry[], today: string): GoalLine {
  const base = { id: goal.id, title: goal.title };
  if (goal.kind === 'count') {
    const target = goal.target ?? 1;
    const left = Math.max(0, target - goal.progress);
    const line = left === 0 ? 'Done!' : goal.dueDate ? `${left} to go by ${nice(goal.dueDate)}` : `${left} to go`;
    return { ...base, fraction: Math.min(1, goal.progress / target), right: `${goal.progress} of ${target}`, line };
  }
  if (goal.kind === 'checklist') {
    const done = goal.items.filter((i) => i.done).length;
    const n = goal.items.length;
    return { ...base, fraction: n ? done / n : 0, right: `${done} of ${n}`, line: done === n && n ? 'All ticked off!' : `${n - done} topics left` };
  }
  // weight: how much of the way from your first weigh-in to the target you've come
  const points = weighIns(logs, goal.habitId);
  const target = goal.target ?? 0;
  const first = points[0]?.kg;
  const latest = points.at(-1)?.kg;
  if (latest === undefined || first === undefined) return { ...base, fraction: null, right: 'no weigh-ins yet', line: 'Log your weight to see progress' };
  const fraction = first === target ? 1 : Math.max(0, Math.min(1, (first - latest) / (first - target)));
  const trend = weightTrend(points);
  const arrive = trend ? predictDay(trend, target, today) : null;
  const line = !trend ? 'A week of weigh-ins gives a prediction'
    : !arrive ? `Moving away from ${kg(target)} at the moment`
    : `At this pace you reach ${kg(target)} around ${nice(arrive)}${goal.dueDate ? `, ${earlyLate(arrive, goal.dueDate)}` : ''}`;
  return { ...base, fraction: round2(fraction), right: `${kg(latest)} now`, line };
}

// ---------------------------------------------------------------- money

/** Spent and earned in the stretch, with categories biggest first. */
export function moneyInPeriod(txns: Transaction[], p: Period): { spent: number; income: number; byCategory: CategoryTotal[] } {
  const by = new Map<string, number>();
  let spent = 0;
  let income = 0;
  for (const t of txns) {
    if (!inPeriod(t.txnDate, p)) continue;
    if (t.kind === 'income') { income += t.amount; continue; }
    spent += t.amount;
    by.set(t.category, (by.get(t.category) ?? 0) + t.amount);
  }
  const byCategory = [...by].map(([category, amount]) => ({ category, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
  return { spent: round2(spent), income: round2(income), byCategory };
}

// ---------------------------------------------------------------- health

/**
 * Steps for every day of the stretch. Health Connect's daily totals (the last 30 days)
 * win; older days come from the steps habit's logs; days with neither are 0.
 */
export function stepsByDay(logs: LogEntry[], stepsHabitId: string | undefined, fromHealth: { day: string; steps: number }[], p: Period): { day: string; steps: number }[] {
  const byDay = new Map<string, number>();
  if (stepsHabitId) for (const l of logs) if (l.habitId === stepsHabitId && l.amount && inPeriod(l.logDate, p)) byDay.set(l.logDate, Math.max(byDay.get(l.logDate) ?? 0, l.amount));
  for (const h of fromHealth) if (inPeriod(h.day, p)) byDay.set(h.day, h.steps);
  const out: { day: string; steps: number }[] = [];
  for (let d = p.from; d <= p.to; d = addDays(d, 1)) out.push({ day: d, steps: byDay.get(d) ?? 0 });
  return out;
}

export function stepsStats(days: { day: string; steps: number }[], goal: number) {
  const total = days.reduce((s, d) => s + d.steps, 0);
  const best = days.reduce<{ day: string; steps: number } | null>((b, d) => (d.steps > (b?.steps ?? 0) ? d : b), null);
  return { total, avg: days.length ? Math.round(total / days.length) : 0, best, daysHit: days.filter((d) => d.steps >= goal).length };
}

/** Workouts (or any habit): how many logs in the stretch and their minutes. */
export function habitSessions(logs: LogEntry[], habit: Habit, p: Period): { sessions: number; minutes: number } {
  const mine = logs.filter((l) => l.habitId === habit.id && inPeriod(l.logDate, p));
  return { sessions: mine.length, minutes: Math.round(mine.reduce((m, l) => m + logMinutes(l, habit), 0)) };
}

/** Average hours of sleep per logged night (the habit counts hours or minutes). */
export function sleepAverage(logs: LogEntry[], habit: Habit, p: Period): number | null {
  const hours = logs
    .filter((l) => l.habitId === habit.id && inPeriod(l.logDate, p) && l.amount)
    .map((l) => (habit.unit === 'min' ? l.amount! / 60 : l.amount!));
  return hours.length ? round1(hours.reduce((a, b) => a + b, 0) / hours.length) : null;
}

/** First and last weigh-in of the stretch; null with fewer than two days. */
export function weightChange(logs: LogEntry[], habitId: string, p: Period): { from: number; to: number; change: number } | null {
  const pts = weighIns(logs, habitId).filter((w) => inPeriod(w.day, p));
  if (pts.length < 2 || daysBetween(pts[0].day, pts.at(-1)!.day) < 1) return null;
  const from = pts[0].kg;
  const to = pts.at(-1)!.kg;
  return { from, to, change: round1(to - from) };
}
