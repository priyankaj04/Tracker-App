// "A plan that adapts" (mockup 3): Monica reads your logs and suggests changes.
// Pure functions; tested in scripts/test-logic.ts. Nothing changes until you approve.
import { addDays, formatMinutes, toMinutes } from '../lib/time';
import type { Habit, LogEntry } from '../lib/types';
import { logMinutes } from './stats';

export type Change =
  | { kind: 'time'; habitId: string; from: string | null; to: string; text: string }
  | { kind: 'duration'; habitId: string; from: number; to: number; text: string }
  | { kind: 'days'; habitId: string; from: number; to: number; text: string };

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};
const toHHMM = (m: number) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const round15 = (m: number) => Math.round(m / 15) * 15;

/**
 * Looks at the last 14 days of logs and suggests, per habit:
 *  - time:     you usually do it 30+ min away from its planned time → move it there
 *  - duration: your timed sessions run 10+ min longer than planned → plan the real length (max 120)
 *  - days:     you did it on more days than planned, two weeks running → plan one more day
 * Needs at least 3 logs of the habit; `minuteOf` turns loggedAt into minutes after midnight.
 */
export function suggestChanges(habits: Habit[], logs: LogEntry[], today: string, minuteOf: (iso: string) => number): Change[] {
  const since = addDays(today, -14);
  const out: Change[] = [];
  for (const h of habits) {
    const recent = logs.filter((l) => l.habitId === h.id && l.logDate > since && l.logDate <= today && !l.isMini);
    if (recent.length < 3) continue;
    // Time: the start of each session = when it was logged minus how long it took.
    const starts = recent.map((l) => minuteOf(l.loggedAt) - Math.round(logMinutes(l, h)));
    const usual = round15(median(starts));
    const planned = h.preferredTime ? toMinutes(h.preferredTime) : null;
    if (usual > 0 && (planned === null || Math.abs(usual - planned) >= 30)) {
      out.push({ kind: 'time', habitId: h.id, from: h.preferredTime, to: toHHMM(usual),
        text: `${h.name} moves to ${formatMinutes(usual)} (that's when you actually do it)` });
    }
    const timed = recent.map((l) => logMinutes(l, h)).filter((m) => m > 0);
    if (timed.length >= 3) {
      const real = Math.min(120, Math.round(median(timed) / 5) * 5);
      if (real - h.durationMin >= 10) {
        out.push({ kind: 'duration', habitId: h.id, from: h.durationMin, to: real, text: `${h.name} goes up to ${real} min` });
      }
    }
    const week1 = new Set(recent.filter((l) => l.logDate > addDays(today, -7)).map((l) => l.logDate)).size;
    const week2 = new Set(recent.filter((l) => l.logDate <= addDays(today, -7)).map((l) => l.logDate)).size;
    if (h.daysPerWeek < 7 && week1 > h.daysPerWeek && week2 > h.daysPerWeek) {
      out.push({ kind: 'days', habitId: h.id, from: h.daysPerWeek, to: h.daysPerWeek + 1, text: `${h.name} gets ${h.daysPerWeek + 1} days a week` });
    }
  }
  return out;
}

/** The habit with one change applied. */
export function applyChange(h: Habit, c: Change): Habit {
  if (c.kind === 'time') return { ...h, preferredTime: c.to };
  if (c.kind === 'duration') return { ...h, durationMin: c.to, goalAmount: h.logType === 'timer' ? c.to : h.goalAmount };
  return { ...h, daysPerWeek: c.to };
}

/** "Monica rewrote 3 things. Guitar moves to 9:30 PM, coding goes up to 65 min, and ..." */
export function monicaSummary(changes: Change[]): string {
  if (!changes.length) return 'Nothing to change this week. Your plan already fits how you live.';
  const parts = changes.slice(0, 3).map((c, i) => (i === 0 ? c.text : c.text.charAt(0).toLowerCase() + c.text.slice(1)));
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')}, and ${parts[parts.length - 1]}`;
  return `${list}${changes.length > 3 ? ` (+${changes.length - 3} more)` : ''}.`;
}

/** Yesterday's planned habits with no log: the "Catch up on yesterday" card. */
export function missedYesterday(plannedIds: string[], logs: LogEntry[], yesterday: string): string[] {
  const done = new Set(logs.filter((l) => l.logDate === yesterday).map((l) => l.habitId));
  return plannedIds.filter((id) => !done.has(id));
}
