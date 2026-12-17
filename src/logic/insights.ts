// "What your data says" (mockup 16) and goal predictions (mockup 15). Pure functions.
import { addDays, daysBetween, formatMinutes, parseDay } from '../lib/time';
import type { Habit, LogEntry } from '../lib/types';
import { logMinutes } from './stats';

export interface Insight { text: string; bold: string; tone: 'blue' | 'butter' | 'mint' }

/**
 * Up to 3 findings, strongest first:
 *  - "You code 30% longer on days you go to the gym" (timed habit A vs days with/without B; 3+ days each side)
 *  - "Guitar sticks best at 9:30 PM: 9 of 10 done there" (the half hour most logs started in; 5+ logs)
 */
export function insights(logs: LogEntry[], habitsById: Record<string, Habit>, minuteOf: (iso: string) => number): Insight[] {
  const out: (Insight & { score: number })[] = [];
  const byHabitDay = new Map<string, Map<string, number>>(); // habit → day → minutes
  for (const l of logs) {
    const h = habitsById[l.habitId];
    if (!h) continue;
    const days = byHabitDay.get(h.id) ?? new Map<string, number>();
    days.set(l.logDate, (days.get(l.logDate) ?? 0) + logMinutes(l, h));
    byHabitDay.set(h.id, days);
  }
  for (const [a, aDays] of byHabitDay) {
    const timedDays = [...aDays].filter(([, m]) => m > 0);
    if (timedDays.length < 6) continue;
    for (const [b, bDays] of byHabitDay) {
      if (a === b) continue;
      const withB = timedDays.filter(([d]) => bDays.has(d)).map(([, m]) => m);
      const without = timedDays.filter(([d]) => !bDays.has(d)).map(([, m]) => m);
      if (withB.length < 3 || without.length < 3) continue;
      const avg = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
      const lift = avg(withB) / avg(without) - 1;
      if (lift >= 0.2) {
        const pct = `${Math.round(lift * 100)}% longer`;
        out.push({ text: `You do ${habitsById[a].name.toLowerCase()} ${pct} on days you do ${habitsById[b].name.toLowerCase()}.`, bold: pct, tone: 'blue', score: lift });
      }
    }
  }
  for (const [id, days] of byHabitDay) {
    const starts = logs.filter((l) => l.habitId === id).map((l) => Math.floor((minuteOf(l.loggedAt) - Math.round(logMinutes(l, habitsById[id]))) / 30) * 30);
    if (starts.length < 5) continue;
    const counts = new Map<number, number>();
    for (const s of starts) counts.set(s, (counts.get(s) ?? 0) + 1);
    const [slot, n] = [...counts].sort((x, y) => y[1] - x[1])[0];
    if (n / starts.length >= 0.5) {
      const at = formatMinutes((slot + 1440) % 1440);
      out.push({ text: `${habitsById[id].name} sticks best at ${at}: ${n} of ${starts.length} done there.`, bold: at, tone: 'mint', score: n / starts.length });
    }
    void days;
  }
  return out.sort((x, y) => y.score - x.score).slice(0, 3).map(({ score: _s, ...rest }) => rest);
}

/** Straight-line fit through weigh-ins (x = days since first, y = kg). */
export function weightTrend(points: { day: string; kg: number }[]): { slopePerDay: number; latest: number } | null {
  if (points.length < 3) return null;
  const sorted = [...points].sort((a, b) => a.day.localeCompare(b.day));
  const x = sorted.map((p) => daysBetween(sorted[0].day, p.day));
  if (x[x.length - 1] < 7) return null; // under a week of data says nothing yet
  const y = sorted.map((p) => p.kg);
  const n = x.length;
  const mx = x.reduce((a, b) => a + b, 0) / n;
  const my = y.reduce((a, b) => a + b, 0) / n;
  const num = x.reduce((s, xi, i) => s + (xi - mx) * (y[i] - my), 0);
  const den = x.reduce((s, xi) => s + (xi - mx) ** 2, 0);
  return { slopePerDay: den ? num / den : 0, latest: y[n - 1] };
}

/** When you'd reach `target` kg at the current pace; null if you're moving the wrong way (or not at all). */
export function predictDay(trend: { slopePerDay: number; latest: number }, target: number, today: string): string | null {
  const gap = target - trend.latest;
  if (Math.abs(gap) < 0.05) return today;
  if (trend.slopePerDay === 0 || Math.sign(gap) !== Math.sign(trend.slopePerDay)) return null;
  const days = Math.ceil(gap / trend.slopePerDay);
  return days > 3650 ? null : addDays(today, days);
}

/** "three months early", "two weeks late", "right on time" (compares predicted with due). */
export function earlyLate(predicted: string, due: string): string {
  const diff = daysBetween(predicted, due); // positive = early
  const abs = Math.abs(diff);
  if (abs < 7) return 'right on time';
  const words = ['', 'one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve'];
  const unit = abs >= 60 ? Math.round(abs / 30) : Math.round(abs / 7);
  const name = abs >= 60 ? 'month' : 'week';
  const n = unit <= 12 ? words[unit] : String(unit);
  return `${n} ${name}${unit > 1 ? 's' : ''} ${diff > 0 ? 'early' : 'late'}`;
}

/** Days still to go for a count goal at a steady daily pace (e.g. a song needs ~N sessions). */
export const daysToGo = (remaining: number, perDay: number) => (perDay > 0 ? Math.ceil(remaining / perDay) : null);

/** Monday of the week a day falls in. */
export const mondayOf = (day: string) => addDays(day, -((parseDay(day).getDay() + 6) % 7));
