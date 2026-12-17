import type { Checkin, Energy, Habit, PlanItem } from '../lib/types';

/** How long a mini version is planned for, in minutes (never longer than the full habit). */
export const MINI_MINUTES = 10;

/** Energy levels that make the morning check-in offer mini versions. */
export const isLowEnergy = (energy: Energy) => energy === 'drained' || energy === 'low';

/**
 * The morning check-in's suggestion for today's plan.
 *
 * On a Drained or Low morning, every planned habit that
 *   - has a mini version, and
 *   - is NOT marked as a priority
 * switches to its mini version: `mini: true` and a shorter slot.
 * On Okay or Great nothing changes.
 *
 * Returns the new items plus the ids that switched, so the screen can list them.
 * Pure: it never changes the `items` array it was given.
 */
export function applyEnergy(
  items: PlanItem[],
  habitsById: Record<string, Habit>,
  energy: Energy,
): { items: PlanItem[]; switched: string[] } {
  if (!isLowEnergy(energy)) return { items, switched: [] };

  const switched: string[] = [];
  const next = items.map((item) => {
    const habit = habitsById[item.habitId];
    if (!habit || habit.priority || !habit.miniVersion || item.mini) return item;
    switched.push(item.habitId);
    return { ...item, duration: Math.min(item.duration, MINI_MINUTES), mini: true };
  });
  return { items: next, switched };
}

/**
 * Today's plan as the screens should show it.
 * The MINI switch is never stored in the plan: it is worked out every time
 * from today's check-in row. So it survives closing the app and looks the
 * same on every device that loads the same check-in.
 */
export function effectiveItems(items: PlanItem[], habitsById: Record<string, Habit>, checkin: Checkin | null): PlanItem[] {
  if (!checkin || !checkin.useMini) return items;
  return applyEnergy(items, habitsById, checkin.energy).items;
}
