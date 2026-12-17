import { addDays, dayKey } from '../lib/time';
import type { LogEntry } from '../lib/types';

/**
 * Which days have at least one log (optionally for one habit)?
 * A Set gives instant "is this day in it?" checks, which the loops below need.
 */
export function activeDays(logs: LogEntry[], habitId?: string): Set<string> {
  const days = new Set<string>();
  for (const log of logs) {
    if (!habitId || log.habitId === habitId) days.add(log.logDate);
  }
  return days;
}

/**
 * Current streak: consecutive days with a log, ending today.
 * If today has no log YET, the streak is still alive, so we count from yesterday.
 * (Otherwise every streak would show 0 each morning, which feels unfair.)
 */
export function currentStreak(logs: LogEntry[], habitId?: string, today = dayKey(), saved: Set<string> = new Set()): number {
  // `saved` = days covered by a Break day pass or a sick/exam/travel mode: they keep the streak alive.
  const days = new Set([...activeDays(logs, habitId), ...saved]);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (days.has(cursor)) {
    count += 1;
    cursor = addDays(cursor, -1);
  }
  return count;
}

/** Longest run of consecutive days, anywhere in the history. */
export function bestStreak(logs: LogEntry[], habitId?: string, saved: Set<string> = new Set()): number {
  const sorted = [...new Set([...activeDays(logs, habitId), ...saved])].sort(); // "YYYY-MM-DD" sorts correctly as text
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of sorted) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}
