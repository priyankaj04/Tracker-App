// Which celebration a new log gets (pure, tested in scripts/test-logic.ts).
//   streak  first log of the day that reaches 3, 7, 14, 21, 30, 50, 75, 100... days
//   cheer   a new badge (7 / 30 / 50 / 100 days of one habit), or everything planned today is done
//   done    any other log
import type { LogEntry } from '../lib/types';
import { BADGE_STEPS, badgeTitle } from './cafe';
import { currentStreak } from './streaks';

export const STREAK_MILESTONES = [3, 7, 14, 21, 30, 50, 75, 100, 150, 200, 250, 300, 365];

export function logCelebration(
  logsWithNew: LogEntry[], entry: LogEntry, plannedToday: string[], saved: Set<string>, today: string,
  habitName?: string,
): { kind: 'done' | 'cheer' | 'streak'; message: string | null } {
  if (entry.logDate === today) {
    const firstToday = logsWithNew.filter((l) => l.logDate === today).length === 1;
    if (firstToday) {
      const streak = currentStreak(logsWithNew, undefined, today, saved);
      if (STREAK_MILESTONES.includes(streak)) return { kind: 'streak', message: `${streak}-day streak! The fire’s going.` };
    }
  }
  const days = new Set(logsWithNew.filter((l) => l.habitId === entry.habitId).map((l) => l.logDate));
  const firstForHabitThatDay = logsWithNew.filter((l) => l.habitId === entry.habitId && l.logDate === entry.logDate).length === 1;
  if (firstForHabitThatDay && BADGE_STEPS.includes(days.size)) {
    return { kind: 'cheer', message: `New episode: ${badgeTitle(habitName ?? 'this habit', days.size)}` };
  }
  if (entry.logDate === today && plannedToday.length) {
    const done = new Set(logsWithNew.filter((l) => l.logDate === today).map((l) => l.habitId));
    const wasDone = new Set(logsWithNew.filter((l) => l.logDate === today && l.id !== entry.id).map((l) => l.habitId));
    const allNow = plannedToday.every((id) => done.has(id));
    const allBefore = plannedToday.every((id) => wasDone.has(id));
    if (allNow && !allBefore) return { kind: 'cheer', message: 'Everything planned today is done. Take a bow.' };
  }
  return { kind: 'done', message: null };
}
