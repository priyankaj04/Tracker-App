import type { LogEntry } from '../lib/types';

export const CUPS_PER_SEASON = 400;
export const MAX_SEASON = 10;

/**
 * How many coffee cups a new log earns.
 *  - 1 for any log
 *  - +2 if it's the first log of the day (the "morning coffee" bonus)
 *  - +1 if this habit already has a streak of 2+ days going
 *  - +1 if it was timed (timers mean real, focused effort)
 * A mini-version log earns exactly 1 cup, with no bonuses: it keeps the
 * streak alive, but the full version stays the better deal.
 */
export function cupsForLog(opts: { firstOfDay: boolean; habitStreak: number; timed: boolean; mini?: boolean }): number {
  if (opts.mini) return 1;
  return 1 + (opts.firstOfDay ? 2 : 0) + (opts.habitStreak >= 2 ? 1 : 0) + (opts.timed ? 1 : 0);
}

export const totalCups = (logs: LogEntry[]) => logs.reduce((sum, log) => sum + log.cups, 0);

/** Season 1..10 plus progress inside the current season. */
export function seasonInfo(cups: number) {
  const season = Math.min(MAX_SEASON, Math.floor(cups / CUPS_PER_SEASON) + 1);
  const finished = season === MAX_SEASON && cups >= CUPS_PER_SEASON * (MAX_SEASON - 1);
  const into = finished ? CUPS_PER_SEASON : cups % CUPS_PER_SEASON;
  return { season, into, needed: CUPS_PER_SEASON, progress: into / CUPS_PER_SEASON };
}
