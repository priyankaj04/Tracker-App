// Weekly recap and season finale numbers (mockup 17), as pure functions.
import { addDays } from '../lib/time';
import type { DayPlan, Habit, LogEntry } from '../lib/types';
import { logMinutes, showedUp } from './stats';

export interface RecapNumbers {
  from: string; to: string;
  daysShowedUp: number;     // days with at least one log
  hours: number;            // timed practice
  cups: number;
  showedUpPct: number | null;
  bestDay: { day: string; count: number } | null;
  mvp: string | null;       // habit with the most time (or logs)
  comeback: string | null;  // habit done this period but not in the one before
}

/** Numbers for any stretch of days (a week for the recap, a season for the finale). */
export function recapNumbers(logs: LogEntry[], plans: DayPlan[], habitsById: Record<string, Habit>, from: string, to: string): RecapNumbers {
  const inside = logs.filter((l) => l.logDate >= from && l.logDate <= to);
  const days = new Set(inside.map((l) => l.logDate));
  const perDay = new Map<string, number>();
  const minutesBy = new Map<string, number>();
  const countBy = new Map<string, number>();
  for (const l of inside) {
    perDay.set(l.logDate, (perDay.get(l.logDate) ?? 0) + 1);
    minutesBy.set(l.habitId, (minutesBy.get(l.habitId) ?? 0) + logMinutes(l, habitsById[l.habitId]));
    countBy.set(l.habitId, (countBy.get(l.habitId) ?? 0) + 1);
  }
  let bestDay: RecapNumbers['bestDay'] = null;
  for (const [day, count] of perDay) if (!bestDay || count > bestDay.count) bestDay = { day, count };
  const ranked = [...countBy.keys()].filter((id) => habitsById[id])
    .sort((a, b) => (minutesBy.get(b) ?? 0) - (minutesBy.get(a) ?? 0) || (countBy.get(b) ?? 0) - (countBy.get(a) ?? 0));
  const length = Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1;
  const before = new Set(logs.filter((l) => l.logDate >= addDays(from, -length) && l.logDate < from).map((l) => l.habitId));
  const comeback = ranked.find((id) => !before.has(id)) ?? null;
  const minutes = [...minutesBy.values()].reduce((a, b) => a + b, 0);
  return {
    from, to,
    daysShowedUp: days.size,
    hours: Math.round((minutes / 60) * 10) / 10,
    cups: inside.reduce((s, l) => s + l.cups, 0),
    showedUpPct: showedUp(plans, logs, { from, to }),
    bestDay,
    mvp: ranked[0] ? habitsById[ranked[0]].name : null,
    comeback: comeback && comeback !== ranked[0] ? habitsById[comeback].name : null,
  };
}

/** Last full Monday–Sunday week before `today` (on Sunday evening: this week). */
export function recapWeek(today: string, sundayCountsAsDone: boolean): { from: string; to: string } {
  const dow = new Date(`${today}T12:00:00`).getDay(); // 0 = Sunday
  const thisMonday = addDays(today, -((dow + 6) % 7));
  if (dow === 0 && sundayCountsAsDone) return { from: thisMonday, to: today };
  return { from: addDays(thisMonday, -7), to: addDays(thisMonday, -1) };
}

/** Home shows the recap card on Sundays (evening) and Mondays. */
export const showRecapCard = (dow: number, minutes: number) => (dow === 0 && minutes >= 18 * 60) || dow === 1;

/** Milestones for "Episode highlights": first 7-day streak, 50th day of a habit, best week. */
export function highlights(logs: LogEntry[], habitsById: Record<string, Habit>, from: string, to: string, episodeOf: (day: string) => number): string[] {
  const out: string[] = [];
  const days = [...new Set(logs.map((l) => l.logDate))].sort();
  let run = 0;
  let prev: string | null = null;
  for (const d of days) {
    run = prev && addDays(prev, 1) === d ? run + 1 : 1;
    prev = d;
    if (run === 7 && d >= from && d <= to) { out.push(`E${episodeOf(d)}: a 7-day streak`); break; }
  }
  const perHabit = new Map<string, Set<string>>();
  for (const l of [...logs].sort((a, b) => a.logDate.localeCompare(b.logDate))) {
    const set = perHabit.get(l.habitId) ?? new Set<string>();
    const before = set.size;
    set.add(l.logDate);
    perHabit.set(l.habitId, set);
    if (set.size !== before && [30, 50, 100].includes(set.size) && l.logDate >= from && l.logDate <= to && habitsById[l.habitId]) {
      out.push(`E${episodeOf(l.logDate)}: ${set.size}th ${habitsById[l.habitId].name} day`);
    }
  }
  return out.slice(0, 5);
}
