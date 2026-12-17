// "Plan vs actual" rows for one past day (mockup 10), as a pure function.
// Tested in scripts/test-logic.ts.
import type { DayPlan, Habit, LogEntry } from '../lib/types';
import { logMinutes } from './stats';

export type RowTone = 'ok' | 'moved' | 'skipped';
export interface HistoryRow {
  habitId: string;
  planned: number;          // minutes after midnight (latest version of the plan)
  actual: number | null;    // when the first log of it happened, or null
  status: string;           // "Done · 50 min", "Moved 45 min later", "Skipped"...
  tone: RowTone;
  mini: boolean;            // only the mini version was done
}

const ON_TIME = 30; // minutes either side still counts as on time

/**
 * @param versions every saved version of that day's plan, oldest first
 * @param minuteOf turns a log's loggedAt into minutes after midnight (local time)
 */
export function historyRows(
  versions: DayPlan[], dayLogs: LogEntry[], habitsById: Record<string, Habit>, minuteOf: (iso: string) => number,
): { rows: HistoryRow[]; done: number; moved: number; skipped: number } {
  const latest = versions.at(-1);
  const first = versions[0];
  const rows: HistoryRow[] = [];
  for (const item of latest?.items ?? []) {
    const habit = habitsById[item.habitId];
    if (!habit) continue;
    const hits = dayLogs.filter((l) => l.habitId === item.habitId).sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    const original = first?.items.find((i) => i.habitId === item.habitId);
    const movedByYou = !!original && original.start !== item.start && versions.some((v) => v.source === 'user');
    const mini = hits.length > 0 && hits.every((l) => l.isMini);
    if (!hits.length) {
      rows.push({ habitId: item.habitId, planned: item.start, actual: null, status: 'Skipped', tone: 'skipped', mini });
      continue;
    }
    const actual = minuteOf(hits[0].loggedAt);
    const minutes = Math.round(hits.reduce((m, l) => m + logMinutes(l, habit), 0));
    const amount = hits.reduce((m, l) => m + (l.amount ?? 0), 0);
    const late = actual - item.start;
    let status: string;
    let tone: RowTone = 'ok';
    if (movedByYou) {
      status = `Moved by you${minutes ? ` · ${minutes} min` : ''}`; tone = 'moved';
    } else if (late > ON_TIME) {
      status = `Moved ${late} min later`; tone = 'moved';
    } else if (minutes && minutes < item.duration * 0.9) {
      status = `Done · ${minutes} of ${item.duration} min`; tone = 'moved';
    } else if (minutes) {
      status = `Done · ${minutes} min`;
    } else if (amount && habit.unit !== 'times') {
      status = `Done · ${Math.round(amount * 10) / 10} ${habit.unit}`;
    } else {
      status = 'Done';
    }
    rows.push({ habitId: item.habitId, planned: item.start, actual, status, tone, mini });
  }
  return {
    rows,
    done: rows.filter((r) => r.tone !== 'skipped').length,
    moved: rows.filter((r) => r.tone === 'moved').length,
    skipped: rows.filter((r) => r.tone === 'skipped').length,
  };
}

/** "7:00", "10:30" (no AM/PM: the column is short; hours past 12 wrap like the mockup). */
export function shortTime(total: number): string {
  const m = ((total % 1440) + 1440) % 1440;
  const h = Math.floor(m / 60);
  return `${h % 12 || 12}:${String(m % 60).padStart(2, '0')}`;
}
