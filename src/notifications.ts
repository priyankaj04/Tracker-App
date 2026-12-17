// Reminders with buttons: Done · Start timer · Snooze 15.
//
// How it works:
//  1. setupNotifications() asks permission once and registers a "category"
//     called habit-reminder, which is the set of buttons shown on the notification.
//  2. scheduleTodayReminders() turns today's plan into one reminder per habit.
//  3. When you press a button, Android tells the app which one (actionIdentifier),
//     and handleReminderResponse() does the matching thing.
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';
import { addDays, dayKey, formatMinutes, nowMinutes, parseDay, prettyDay } from './lib/time';
import type { DayPlan, Habit, Subscription } from './lib/types';
import { formatRupees, nextRenewal } from './logic/money';
import { coaches } from './theme';

export const CATEGORY = 'habit-reminder';
const CHANNEL = 'reminders';

// Show reminders even while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function setupNotifications(): Promise<boolean> {
  if (!Device.isDevice) return false; // emulators may not show notifications reliably
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(CHANNEL, {
      name: 'Habit reminders',
      importance: Notifications.AndroidImportance.HIGH,
      lightColor: '#E8774A',
    });
  }
  const current = await Notifications.getPermissionsAsync();
  const granted = current.granted || (await Notifications.requestPermissionsAsync()).granted;
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'done', buttonTitle: 'Done', options: { opensAppToForeground: true } },
    { identifier: 'timer', buttonTitle: 'Start timer', options: { opensAppToForeground: true } },
    { identifier: 'snooze', buttonTitle: 'Snooze 15', options: { opensAppToForeground: false } },
  ]);
  return granted;
}

interface ReminderData { kind: 'plan'; habitId: string; [key: string]: unknown }

function content(habit: Habit): Notifications.NotificationContentInput {
  const coach = coaches[habit.coach];
  return {
    title: `${coach.name}: ${habit.name} time`,
    body: `${habit.durationMin} min planned. ${coach.nudge}`,
    categoryIdentifier: CATEGORY,
    data: { kind: 'plan', habitId: habit.id } satisfies ReminderData,
  };
}

/** Replace today's reminders with ones that match the current plan. */
export async function scheduleTodayReminders(plan: DayPlan | null, habitsById: Record<string, Habit>) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as Partial<ReminderData> | undefined)?.kind === 'plan')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  if (!plan) return 0;
  const now = nowMinutes();
  let count = 0;
  for (const item of plan.items) {
    const habit = habitsById[item.habitId];
    if (!habit || item.start <= now) continue; // no reminders for the past
    const at = new Date();
    at.setHours(Math.floor(item.start / 60), item.start % 60, 0, 0);
    await Notifications.scheduleNotificationAsync({
      content: content(habit),
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
    count += 1;
  }
  return count;
}

export async function snooze(habit: Habit, minutes = 15) {
  await Notifications.scheduleNotificationAsync({
    content: { ...content(habit), body: `Snoozed. ${habit.name} is back, ${minutes} minutes later.` },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: minutes * 60, channelId: CHANNEL },
  });
}

/** What each button does. The screens pass in their own logHabit and navigation. */
export async function handleReminderResponse(
  response: Notifications.NotificationResponse,
  deps: {
    habitsById: Record<string, Habit>;
    logDone: (habit: Habit) => Promise<void>;
    openLog: (habitId: string, mode: 'timer' | 'default') => void;
  },
) {
  const data = response.notification.request.content.data as Partial<ReminderData> | undefined;
  const habit = data?.habitId ? deps.habitsById[data.habitId] : undefined;
  if (!habit) return;
  await Notifications.dismissNotificationAsync(response.notification.request.identifier);
  switch (response.actionIdentifier) {
    case 'done': return deps.logDone(habit);
    case 'snooze': return snooze(habit);
    case 'timer': return deps.openLog(habit.id, 'timer');
    default: return deps.openLog(habit.id, 'default'); // tapped the notification itself
  }
}

export const describeReminder = (habit: Habit, start: number) => `${habit.name} at ${formatMinutes(start)}`;

/**
 * One reminder at 10 AM two days before each subscription renews.
 * Rebuilt from scratch whenever the list changes (old ones are cancelled first).
 */
export async function scheduleRenewalReminders(subs: Subscription[]) {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  await Promise.all(
    scheduled
      .filter((n) => (n.content.data as { kind?: string } | undefined)?.kind === 'renewal')
      .map((n) => Notifications.cancelScheduledNotificationAsync(n.identifier)),
  );
  const today = dayKey();
  for (const s of subs) {
    const renews = nextRenewal(s, today);
    if (!renews) continue;
    const at = parseDay(addDays(renews, -2));
    at.setHours(10, 0, 0, 0);
    if (at.getTime() <= Date.now()) continue;
    await Notifications.scheduleNotificationAsync({
      content: { title: `${s.name} renews ${prettyDay(renews)}`, body: `${formatRupees(s.amount)} · cancel before then if you don’t need it.`, data: { kind: 'renewal' } },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: at, channelId: CHANNEL },
    });
  }
}

/** "Your week, recapped" every Sunday at 7 PM. Scheduled once; tapping it opens the recap. */
export async function scheduleWeeklyRecap() {
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (scheduled.some((n) => (n.content.data as { kind?: string } | undefined)?.kind === 'recap')) return;
  await Notifications.scheduleNotificationAsync({
    content: { title: 'Your week, recapped', body: 'Days you showed up, hours, cups and the week’s MVP.', data: { kind: 'recap' } },
    // weekday: 1 = Sunday in expo-notifications
    trigger: { type: Notifications.SchedulableTriggerInputTypes.WEEKLY, weekday: 1, hour: 19, minute: 0, channelId: CHANNEL },
  });
}

/** True if this notification is the weekly recap (the app then opens /recap). */
export const isRecapResponse = (r: Notifications.NotificationResponse) =>
  (r.notification.request.content.data as { kind?: string } | undefined)?.kind === 'recap';
