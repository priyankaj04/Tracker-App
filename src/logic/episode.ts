import { daysBetween, dayKey } from '../lib/time';
import type { Habit, LogEntry } from '../lib/types';

/** Episode number = days since you started using the app (day 1 = episode 1). */
export function episodeNumber(startDay: string, today = dayKey()): number {
  return Math.max(1, daysBetween(startDay, today) + 1);
}

/**
 * Today's sitcom-style title, written from what you logged.
 * Picks the biggest timed or amount log; falls back to a starter title.
 */
export function episodeTitle(
  name: string,
  todaysLogs: LogEntry[],
  habitsById: Record<string, Habit>,
  allPlannedDone: boolean,
): string {
  if (allPlannedDone && todaysLogs.length) return `The One Where ${name} Did It All`;
  if (!todaysLogs.length) return `The One Where ${name} Shows Up`;
  const biggest = [...todaysLogs].sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0))[0];
  const habit = habitsById[biggest.habitId];
  if (!habit) return `The One Where ${name} Shows Up`;
  if (habit.unit === 'min' && biggest.amount) return `The One With ${Math.round(biggest.amount)} Minutes of ${habit.name}`;
  if (habit.unit === 'kg') return 'The One With the Weigh-In';
  if (biggest.amount) return `The One With ${biggest.amount} ${habit.unit} of ${habit.name}`;
  return `The One Where ${name} Did ${habit.name}`;
}
