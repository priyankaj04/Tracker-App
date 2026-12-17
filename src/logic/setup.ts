import { toMinutes } from '../lib/time';
import type { CoachId, FixedBlock, Habit, Profile } from '../lib/types';

/** Everything the setup quiz asks, in one object. Times are "HH:MM", 24-hour. */
export interface QuizAnswers {
  wakeTime: string;
  weekendWakeTime: string | null;
  sleepTime: string;
  /** College or work hours; null = "I don't have fixed hours". */
  work: { label: string; startTime: string; endTime: string; weekdays: number[] } | null;
  goals: string;
  targetWeight: number | null;
  /** Per habit id: how often, which coach, and whether it's a priority. */
  habits: Record<string, { daysPerWeek: number; coach: CoachId; priority: boolean }>;
}

/** What the app saves when the quiz is finished. */
export interface SetupResult {
  profile: Profile;
  /** The college/work block to save (with the old block's id when re-running), or null. */
  block: (Omit<FixedBlock, 'id'> & { id?: string }) | null;
  habits: Habit[];
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** A friendly message for the first impossible answer, or null if everything is fine. */
export function quizProblems(a: QuizAnswers): string | null {
  const times = [a.wakeTime, a.sleepTime, a.weekendWakeTime, a.work?.startTime, a.work?.endTime];
  if (times.some((t) => t != null && !TIME.test(t))) return 'Times look like 06:30 (24-hour).';
  if (toMinutes(a.sleepTime) <= toMinutes(a.wakeTime)) return 'Your sleep time needs to be after you wake up.';
  if (a.weekendWakeTime && toMinutes(a.sleepTime) <= toMinutes(a.weekendWakeTime)) return 'Your sleep time needs to be after your weekend wake-up.';
  if (a.work) {
    if (toMinutes(a.work.endTime) <= toMinutes(a.work.startTime)) return 'College or work needs to end after it starts.';
    if (a.work.weekdays.length === 0) return 'Pick at least one day for college or work.';
  }
  if (a.targetWeight !== null && !(a.targetWeight >= 20 && a.targetWeight <= 300)) return 'Target weight is in kg, between 20 and 300.';
  return null;
}

/**
 * Turn quiz answers into what gets saved: the profile, one fixed block, and the habits.
 * Pure: no saving happens here, the screen does that with the result.
 *
 * Re-running the quiz must not pile up duplicate "College" blocks, so if a block
 * with the same label already exists we reuse its id (the save then updates it).
 */
export function quizToSetup(a: QuizAnswers, profile: Profile, habits: Habit[], blocks: FixedBlock[]): SetupResult {
  const goals = a.goals.trim();
  const nextProfile: Profile = {
    ...profile,
    wakeTime: a.wakeTime,
    weekendWakeTime: a.weekendWakeTime,
    sleepTime: a.sleepTime,
    goals: goals || null,
    targetWeight: a.targetWeight,
    onboarded: true,
  };

  let block: SetupResult['block'] = null;
  if (a.work) {
    const label = a.work.label.trim() || 'College';
    const existing = blocks.find((b) => b.label.toLowerCase() === label.toLowerCase());
    block = {
      ...(existing ? { id: existing.id } : {}),
      label,
      startTime: a.work.startTime,
      endTime: a.work.endTime,
      weekdays: [...a.work.weekdays].sort((x, y) => x - y),
    };
  }

  const nextHabits = habits.map((h) => {
    const pick = a.habits[h.id];
    if (!pick) return h;
    return { ...h, daysPerWeek: Math.max(1, Math.min(7, Math.round(pick.daysPerWeek))), coach: pick.coach, priority: pick.priority };
  });

  return { profile: nextProfile, block, habits: nextHabits };
}
