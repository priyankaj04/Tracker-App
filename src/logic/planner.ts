import { parseDay, toMinutes } from '../lib/time';
import type { ModeKind, FixedBlock, Habit, PlanItem, Profile } from '../lib/types';

/** A span of the day in minutes after midnight: [start, end). */
export interface Span { start: number; end: number; label?: string }

const GAP = 10;  // minutes of breathing room between two habits
const STEP = 5;  // the planner tries start times in 5-minute steps

/**
 * Which weekdays (Mon = 0 ... Sun = 6) a habit happens on, spread out evenly.
 * 3 days a week → Mon, Wed, Fri.  7 → every day.
 */
export function spreadDays(daysPerWeek: number): number[] {
  const k = Math.max(1, Math.min(7, Math.round(daysPerWeek)));
  return Array.from({ length: k }, (_, i) => Math.floor((i * 7) / k));
}

/** Monday-first weekday index for a day key (Mon = 0 ... Sun = 6). */
export const mondayIndex = (key: string) => (parseDay(key).getDay() + 6) % 7;

/**
 * When you wake up on a given day: the weekend time on Saturday and Sunday
 * (if you set one in the setup quiz), otherwise the weekday time.
 */
export function wakeFor(profile: Profile, key: string): string {
  const sundayIndex = parseDay(key).getDay(); // 0 = Sunday, 6 = Saturday
  const weekend = sundayIndex === 0 || sundayIndex === 6;
  return weekend && profile.weekendWakeTime ? profile.weekendWakeTime : profile.wakeTime;
}

/** Habits planned for a given day, based on how many days a week each one has. */
export function habitsForDay(habits: Habit[], key: string): Habit[] {
  const w = mondayIndex(key);
  return habits.filter((h) => spreadDays(h.daysPerWeek).includes(w));
}

/** Busy time: before waking, after sleeping, and fixed blocks like college. */
/** Extra things that shape a day: phone-calendar events and a mode (exam, travel, sick). */
export interface DayExtras { events?: Span[]; mode?: ModeKind | null }

export function busySpans(profile: Profile, blocks: FixedBlock[], key: string, events: Span[] = []): Span[] {
  const sundayIndex = parseDay(key).getDay(); // fixed_blocks use 0 = Sunday
  const spans: Span[] = [
    { start: 0, end: toMinutes(wakeFor(profile, key)), label: 'Asleep' },
    { start: toMinutes(profile.sleepTime), end: 1440, label: 'Asleep' },
  ];
  for (const b of blocks) {
    if (b.weekdays.includes(sundayIndex)) {
      spans.push({ start: toMinutes(b.startTime), end: toMinutes(b.endTime), label: b.label });
    }
  }
  for (const e of events) spans.push(e); // calendar events block time just like college
  return spans.sort((a, b) => a.start - b.start);
}

const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** Is [start, start + duration) free, keeping a small gap around habits already placed? */
function isFree(start: number, duration: number, busy: Span[], placed: Span[]): boolean {
  const me = { start, end: start + duration };
  if (busy.some((s) => overlaps(me, s))) return false;
  return !placed.some((p) => overlaps(me, { start: p.start - GAP, end: p.end + GAP }));
}

/**
 * Build a day plan automatically.
 *  1. Block out sleep and fixed times (college, work).
 *  2. Place habits that have a preferred time first, as close to it as possible.
 *  3. Fit the rest into the earliest free gaps after waking up.
 * Returns the plan, plus any habits that didn't fit (so the screen can say so).
 */
export function buildDayPlan(
  habits: Habit[],
  profile: Profile,
  blocks: FixedBlock[],
  key: string,
  extras: DayExtras = {},
): { items: PlanItem[]; unplaced: Habit[] } {
  // Sick day: rest, nothing planned. Exam mode: only priority habits.
  if (extras.mode === 'sick') return { items: [], unplaced: [] };
  if (extras.mode === 'exam') habits = habits.filter((h) => h.priority);
  const busy = busySpans(profile, blocks, key, extras.events);
  const wake = toMinutes(wakeFor(profile, key));
  const sleep = toMinutes(profile.sleepTime);

  const todays = habitsForDay(habits, key).sort((a, b) => {
    // Habits with a preferred time go first, in time order; then by your own ordering.
    if (a.preferredTime && b.preferredTime) return toMinutes(a.preferredTime) - toMinutes(b.preferredTime);
    if (a.preferredTime) return -1;
    if (b.preferredTime) return 1;
    return a.sortOrder - b.sortOrder;
  });

  const placed: (Span & { habitId: string })[] = [];
  const unplaced: Habit[] = [];

  for (const h of todays) {
    const wanted = h.preferredTime ? toMinutes(h.preferredTime) : wake + 15;
    let found: number | null = null;
    // Search forward from the wanted time, then (if nothing) from the start of the day.
    for (const from of [wanted, wake]) {
      for (let s = Math.max(from, wake); s + h.durationMin <= sleep; s += STEP) {
        if (isFree(s, h.durationMin, busy, placed)) { found = s; break; }
      }
      if (found !== null) break;
    }
    if (found === null) unplaced.push(h);
    else placed.push({ habitId: h.id, start: found, end: found + h.durationMin });
  }

  const items = placed
    .sort((a, b) => a.start - b.start)
    .map((p) => ({ habitId: p.habitId, start: p.start, duration: p.end - p.start }));
  return { items, unplaced };
}

/** What an item clashes with after you move it (another habit or a fixed block), if anything. */
export function findClash(item: PlanItem, items: PlanItem[], busy: Span[], names: Record<string, string>): string | null {
  const me = { start: item.start, end: item.start + item.duration };
  const block = busy.find((b) => overlaps(me, b));
  if (block) return block.label ?? 'a fixed time';
  const other = items.find((o) => o.habitId !== item.habitId && overlaps(me, { start: o.start, end: o.start + o.duration }));
  return other ? names[other.habitId] ?? 'another habit' : null;
}
