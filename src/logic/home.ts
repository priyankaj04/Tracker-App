// Small Home-screen rules (mockup 1), as pure functions. Tested in scripts/test-logic.ts.
import { MONTH_SHORT, addDays, parseDay } from '../lib/time';
import type { Habit, LogEntry, ModeKind } from '../lib/types';

export type StripState = 'done' | 'today' | 'empty';

/** Monday→Sunday of this week: purple = logged something, orange = today, cream = not (yet). */
export function weekStrip(logs: LogEntry[], today: string): { label: string; day: string; state: StripState }[] {
  const monday = addDays(today, -((parseDay(today).getDay() + 6) % 7));
  const logged = new Set(logs.map((l) => l.logDate));
  return ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((label, i) => {
    const day = addDays(monday, i);
    const state: StripState = day === today ? 'today' : day < today && logged.has(day) ? 'done' : 'empty';
    return { label, day, state };
  });
}

/**
 * Weight change this month, from the habit measured in kg: latest weigh-in minus the
 * first one this month (or the last one before the month, if there's none yet this month).
 */
export function weightJourney(logs: LogEntry[], habits: Habit[], today: string): { change: number; since: string } | null {
  const ids = new Set(habits.filter((h) => h.unit === 'kg').map((h) => h.id));
  const weighIns = logs.filter((l) => ids.has(l.habitId) && l.amount !== null && l.logDate <= today)
    .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
  if (weighIns.length < 2) return null;
  const monthStart = `${today.slice(0, 7)}-01`;
  const base = weighIns.find((l) => l.logDate >= monthStart) ?? weighIns[0];
  const latest = weighIns[weighIns.length - 1];
  if (base === latest) return null;
  const d = parseDay(base.logDate);
  return { change: Math.round(((latest.amount ?? 0) - (base.amount ?? 0)) * 10) / 10, since: `${d.getDate()} ${MONTH_SHORT[d.getMonth()]}` };
}

export type NoticeKind = 'checkin' | 'inbox' | 'recap' | 'mode';
export interface Notice { kind: NoticeKind; title: string; sub: string }

const MODE_TITLE: Record<ModeKind, string> = {
  exam: 'Exam mode: only your priority habits today',
  travel: 'Travel mode: mini versions today',
  sick: 'Sick day: rest, nothing is planned',
};

/**
 * The "Needs you" row on Home: every notice that applies now, most urgent first.
 * Things you can act on come before things that only inform you.
 */
export function homeNotices(a: { checkin: boolean; toConfirm: number; recap: boolean; mode: ModeKind | null }): Notice[] {
  const list: Notice[] = [];
  if (a.checkin) list.push({ kind: 'checkin', title: 'Morning check-in', sub: 'How’s your energy? One tap, and the plan fits the day.' });
  if (a.toConfirm > 0) list.push({ kind: 'inbox', title: `${a.toConfirm} to confirm in your inbox`, sub: 'Their time has passed. One tap logs each.' });
  if (a.recap) list.push({ kind: 'recap', title: 'Your week, recapped', sub: 'Days showed up, hours, cups and the week’s MVP.' });
  if (a.mode) list.push({ kind: 'mode', title: MODE_TITLE[a.mode], sub: 'Your streak is safe today. Tap to change.' });
  return list;
}
