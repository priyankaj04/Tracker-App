// Café rules (mockup 4), as pure functions. Tested in scripts/test-logic.ts.
//   balance        cups earned (logs + savings) minus cups spent, never below 0
//   breakPassDay   which missed day a Break day pass would save
//   badges         "The One With 30 Days of Guitar" at 7 / 30 / 50 / 100 days of a habit
//   savedDays      days that keep a streak alive: passes + mode days (exam, travel, sick)
import { addDays, parseDay } from '../lib/time';
import type { Habit, LogEntry, Mode, Purchase } from '../lib/types';

export const BREAK_PASS_COST = 150;
export const BREAK_PASS_NAME = 'Break day pass';
export const BADGE_STEPS = [7, 30, 50, 100];

/** What you can spend. Earned cups come from logs plus savings; spending never takes it below 0. */
export function cupBalance(earned: number, purchases: Purchase[]): number {
  const spent = purchases.reduce((sum, p) => sum + p.cups, 0);
  return Math.max(0, earned - spent);
}

/** Cups earned in the last 7 days (the "+86 this week" line). */
export const cupsThisWeek = (logs: LogEntry[], today: string) =>
  logs.filter((l) => l.logDate > addDays(today, -7) && l.logDate <= today).reduce((s, l) => s + l.cups, 0);

/** Every day in a list of date ranges (inclusive). */
export function modeDays(modes: Mode[]): Set<string> {
  const days = new Set<string>();
  for (const m of modes) for (let d = m.fromDay; d <= m.toDay; d = addDays(d, 1)) days.add(d);
  return days;
}

/** Days that count as "showed up" for streaks without a log: passes and mode days. */
export function savedDays(freezes: string[], modes: Mode[]): Set<string> {
  return new Set([...freezes, ...modeDays(modes)]);
}

/**
 * The day a Break day pass would save: the most recent day in the last 7 days
 * (not today) with no log, not already saved, and on or after the day you started.
 * null = no gap to fill, so the pass can't be bought.
 */
export function breakPassDay(logs: LogEntry[], saved: Set<string>, startedOn: string | null, today: string): string | null {
  const logged = new Set(logs.map((l) => l.logDate));
  for (let i = 1; i <= 7; i++) {
    const day = addDays(today, -i);
    if (startedOn && day < startedOn) return null;
    if (!logged.has(day) && !saved.has(day)) return day;
  }
  return null;
}

export interface Badge { habitId: string; habitName: string; days: number; step: number; earned: boolean; title: string }

/** Title for a badge: "The One With 30 Days of Guitar". */
export const badgeTitle = (habitName: string, step: number) => `The One With ${step} Days of ${habitName}`;

/**
 * Earned badges (the highest step reached per habit), biggest first, then the
 * next one to aim for (the habit closest to its next step) as a locked "?".
 */
export function badges(dayCounts: Record<string, number>, habits: Habit[]): Badge[] {
  const earned: Badge[] = [];
  let next: Badge | null = null;
  for (const h of habits) {
    const days = dayCounts[h.id] ?? 0;
    const reached = BADGE_STEPS.filter((s) => days >= s);
    if (reached.length) {
      const step = reached[reached.length - 1];
      earned.push({ habitId: h.id, habitName: h.name, days, step, earned: true, title: badgeTitle(h.name, step) });
    }
    const upcoming = BADGE_STEPS.find((s) => days < s);
    if (upcoming) {
      const gap = upcoming - days;
      if (!next || gap < next.step - next.days) next = { habitId: h.id, habitName: h.name, days, step: upcoming, earned: false, title: badgeTitle(h.name, upcoming) };
    }
  }
  earned.sort((a, b) => b.step - a.step || b.days - a.days);
  return next ? [...earned, next] : earned;
}

const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayName = (day: string) => WEEKDAY_LONG[parseDay(day).getDay()];
