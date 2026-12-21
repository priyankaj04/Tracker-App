// Quick checks for the pure logic (no phone needed). Run: npm test
import assert from 'node:assert/strict';
import { addDays, dayKey, formatDuration, formatMinutes, toMinutes } from '../src/lib/time';
import type { FixedBlock, Habit, LogEntry, PlanItem, Profile, Sticker } from '../src/lib/types';
import { applyEnergy, effectiveItems, MINI_MINUTES } from '../src/logic/energy';
import { friendlyError, isOfflineError } from '../src/lib/net';
import { tabBarLayout } from '../src/logic/layout';
import { quizProblems, quizToSetup, type QuizAnswers } from '../src/logic/setup';
import { isBlockedQuery, stickerForDay, stickerSearchUrl } from '../src/logic/stickers';
import { episodeTitle } from '../src/logic/episode';
import { buildDayPlan, findClash, busySpans, spreadDays, habitsForDay, wakeFor } from '../src/logic/planner';
import { cupsForLog, seasonInfo } from '../src/logic/rewards';
import { bestStreak, currentStreak } from '../src/logic/streaks';
import { budgetRows, formatRupees, leftToSpend, monthKey, monthTotals, nextRenewal, paceCheck, rachelMoneyLine, renewalsDue, savingsCups, shortLabel, monthlyCost } from '../src/logic/money';
import type { DayPlan, Subscription, Transaction } from '../src/lib/types';
import { homeNotices, weekStrip, weightJourney } from '../src/logic/home';
import { historyRows, shortTime } from '../src/logic/history';
import { BREAK_PASS_COST, badges, breakPassDay, cupBalance, cupsThisWeek, modeDays, savedDays } from '../src/logic/cafe';
import { recapNumbers, recapWeek, showRecapCard } from '../src/logic/recap';
import { applyChange, missedYesterday, monicaSummary, suggestChanges } from '../src/logic/adapt';
import { earlyLate, insights, predictDay, weightTrend } from '../src/logic/insights';
import { dsaSummary, pipeline } from '../src/logic/internship';
import type { Application, Mode, Purchase } from '../src/lib/types';
import { dailySeries, habitMeasure, habitTotals, plannedDone, timeOfDay, weekdayCounts, weeklySeries } from '../src/logic/habitStats';
import { goalSummary, habitSessions, moneyInPeriod, sleepAverage, stepsByDay, stepsStats, weightChange } from '../src/logic/overview';
import { cleanMerchant, guessCategory, guessHealthMap, healthToLogs, isSamePayment, looksLikeBankSender, moneyLabel, parseBankSms, parseEmail, parseReceipt, senderName, stepsSummary, syncDue } from '../src/logic/auto';
import { logCelebration } from '../src/logic/celebrate';
import { CREDIT_START_DAY, classifySms, creditInsights, creditLine, creditProviderOf, creditSummary, parseDueDate } from '../src/logic/credit';
import type { CreditEvent } from '../src/lib/types';
import { bestSlot, hoursByHabit, monthCells, mostSkipped, periods, seasonStart, showedUp, slotLabel } from '../src/logic/stats';

let passed = 0;
const test = (name: string, fn: () => void) => { fn(); passed += 1; console.log('  ✓', name); };

const log = (habitId: string, logDate: string, extra: Partial<LogEntry> = {}): LogEntry => ({
  id: `${habitId}-${logDate}-${Math.random()}`, habitId, logDate, loggedAt: `${logDate}T08:00:00Z`,
  amount: null, durationSec: null, note: null, cups: 1, source: 'manual', isMini: false, ...extra,
});
const habit = (id: string, extra: Partial<Habit> = {}): Habit => ({
  id, name: id, logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 7, coach: 'monica',
  preferredTime: null, durationMin: 30, miniVersion: null, sortOrder: 0, priority: false, ...extra,
});
const profile: Profile = {
  id: 'me', displayName: 'Priyanka', wakeTime: '06:30', sleepTime: '23:30',
  weekendWakeTime: null, goals: null, targetWeight: null, onboarded: true,
  createdAt: null, sounds: true, useCalendar: false, dsaWeeklyTarget: 15, auto: {},
};
const college: FixedBlock = { id: 'c', label: 'College', weekdays: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '16:30' };
const WED = '2026-12-16'; // a Wednesday
const SAT = '2026-12-19';

console.log('time');
test('day keys use local dates and move across months', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.match(dayKey(), /^\d{4}-\d{2}-\d{2}$/);
});
test('minutes format both ways', () => {
  assert.equal(toMinutes('07:30'), 450);
  assert.equal(toMinutes('21:05:00'), 1265);
  assert.equal(formatMinutes(450), '7:30 AM');
  assert.equal(formatMinutes(0), '12:00 AM');
  assert.equal(formatMinutes(1290), '9:30 PM');
  assert.equal(formatDuration(1834), '30:34');
  assert.equal(formatDuration(3725), '1:02:05');
});

console.log('streaks');
test('streak counts back from today', () => {
  const logs = [log('g', WED), log('g', addDays(WED, -1)), log('g', addDays(WED, -2)), log('g', addDays(WED, -4))];
  assert.equal(currentStreak(logs, undefined, WED), 3);
});
test('no log yet today keeps yesterday’s streak alive', () => {
  const logs = [log('g', addDays(WED, -1)), log('g', addDays(WED, -2))];
  assert.equal(currentStreak(logs, undefined, WED), 2);
});
test('a missed day breaks it', () => {
  assert.equal(currentStreak([log('g', addDays(WED, -2))], undefined, WED), 0);
});
test('per-habit streak ignores other habits', () => {
  const logs = [log('g', WED), log('x', addDays(WED, -1)), log('g', addDays(WED, -1))];
  assert.equal(currentStreak(logs, 'g', WED), 2);
  assert.equal(currentStreak(logs, 'x', WED), 1);
});
test('best streak finds the longest run', () => {
  const days = ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-10', '2026-11-11'];
  assert.equal(bestStreak(days.map((d) => log('g', d))), 3);
});

console.log('rewards');
test('cups: base, first-of-day, streak, timer bonuses', () => {
  assert.equal(cupsForLog({ firstOfDay: false, habitStreak: 0, timed: false }), 1);
  assert.equal(cupsForLog({ firstOfDay: true, habitStreak: 5, timed: true }), 5);
});
test('seasons every 400 cups, capped at 10', () => {
  assert.deepEqual(seasonInfo(0).season, 1);
  assert.equal(seasonInfo(399).season, 1);
  assert.equal(seasonInfo(400).season, 2);
  assert.equal(seasonInfo(1240).into, 40);
  assert.equal(seasonInfo(99999).season, 10);
  assert.equal(seasonInfo(99999).progress, 1);
});

console.log('planner');
test('days per week spread evenly', () => {
  assert.deepEqual(spreadDays(3), [0, 2, 4]); // Mon, Wed, Fri
  assert.deepEqual(spreadDays(7), [0, 1, 2, 3, 4, 5, 6]);
  assert.deepEqual(spreadDays(1), [0]);
});
test('only habits due today are planned', () => {
  const hs = [habit('daily'), habit('weekly', { daysPerWeek: 1 })]; // weekly = Mondays
  assert.deepEqual(habitsForDay(hs, WED).map((h) => h.id), ['daily']);
});
test('nothing is placed inside college or sleep', () => {
  const hs = Array.from({ length: 8 }, (_, i) => habit(`h${i}`, { durationMin: 45 }));
  const { items } = buildDayPlan(hs, profile, [college], WED);
  for (const it of items) {
    const end = it.start + it.duration;
    assert.ok(it.start >= toMinutes('06:30') && end <= toMinutes('23:30'), 'inside waking hours');
    assert.ok(end <= toMinutes('09:00') || it.start >= toMinutes('16:30'), `outside college: ${formatMinutes(it.start)}`);
  }
});
test('preferred times are respected when free', () => {
  const { items } = buildDayPlan([habit('gym', { preferredTime: '07:00', durationMin: 45 }), habit('guitar', { preferredTime: '21:30' })], profile, [college], WED);
  assert.equal(formatMinutes(items.find((i) => i.habitId === 'gym')!.start), '7:00 AM');
  assert.equal(formatMinutes(items.find((i) => i.habitId === 'guitar')!.start), '9:30 PM');
});
test('a preferred time inside college moves to after college', () => {
  const { items } = buildDayPlan([habit('learn', { preferredTime: '10:00' })], profile, [college], WED);
  assert.equal(formatMinutes(items[0].start), '4:30 PM');
});
test('college does not block Saturdays', () => {
  const { items } = buildDayPlan([habit('learn', { preferredTime: '10:00' })], profile, [college], SAT);
  assert.equal(formatMinutes(items[0].start), '10:00 AM');
});
test('habits never overlap each other', () => {
  const hs = Array.from({ length: 10 }, (_, i) => habit(`h${i}`, { preferredTime: '18:00', durationMin: 30 }));
  const { items } = buildDayPlan(hs, profile, [college], WED);
  const sorted = [...items].sort((a, b) => a.start - b.start);
  for (let i = 1; i < sorted.length; i++) assert.ok(sorted[i].start >= sorted[i - 1].start + sorted[i - 1].duration);
});
test('what does not fit is reported, not dropped silently', () => {
  const tiny: Profile = { ...profile, wakeTime: '22:00', sleepTime: '23:00' };
  const { items, unplaced } = buildDayPlan([habit('a', { durationMin: 45 }), habit('b', { durationMin: 45 })], tiny, [], WED);
  assert.equal(items.length, 1);
  assert.equal(unplaced.length, 1);
});
test('clash detection names what you moved into', () => {
  const busy = busySpans(profile, [college], WED);
  const items = [{ habitId: 'a', start: 1020, duration: 30 }, { habitId: 'b', start: 1035, duration: 30 }];
  assert.equal(findClash(items[1], items, busy, { a: 'Coding', b: 'Guitar' }), 'Coding');
  assert.equal(findClash({ habitId: 'a', start: 600, duration: 30 }, items, busy, {}), 'College');
  assert.equal(findClash({ habitId: 'a', start: 1200, duration: 30 }, items, busy, {}), null);
});

console.log('episodes');
test('titles come from the biggest log', () => {
  const byId = { g: habit('g', { name: 'Guitar' }), c: habit('c', { name: 'Coding' }) };
  assert.equal(episodeTitle('Priyanka', [], byId, false), 'The One Where Priyanka Shows Up');
  assert.equal(episodeTitle('Priyanka', [log('g', WED, { amount: 20 }), log('c', WED, { amount: 65 })], byId, false), 'The One With 65 Minutes of Coding');
  assert.equal(episodeTitle('Priyanka', [log('g', WED)], byId, true), 'The One Where Priyanka Did It All');
});

console.log('release 2.1: mini logs');
test('a mini log earns exactly 1 cup, with no bonuses', () => {
  assert.equal(cupsForLog({ firstOfDay: true, habitStreak: 9, timed: true, mini: true }), 1);
  assert.equal(cupsForLog({ firstOfDay: true, habitStreak: 9, timed: true }), 5);
});
test('mini logs still count for streaks', () => {
  const logs = [log('g', WED, { isMini: true }), log('g', addDays(WED, -1))];
  assert.equal(currentStreak(logs, 'g', WED), 2);
});

console.log('release 2.1: weekend wake time');
test('weekends use the weekend wake time, weekdays do not', () => {
  const p: Profile = { ...profile, weekendWakeTime: '08:00' };
  assert.equal(wakeFor(p, SAT), '08:00');
  assert.equal(wakeFor(p, addDays(SAT, 1)), '08:00'); // Sunday
  assert.equal(wakeFor(p, WED), '06:30');
  assert.equal(wakeFor(profile, SAT), '06:30'); // not set = same as weekdays
});
test('the planner never plans before the weekend wake time', () => {
  const p: Profile = { ...profile, weekendWakeTime: '08:00' };
  const { items } = buildDayPlan([habit('gym', { preferredTime: '07:00' })], p, [], SAT);
  assert.equal(formatMinutes(items[0].start), '8:00 AM');
});

console.log('release 2.1: morning check-in');
const gym = habit('gym', { miniVersion: '15 push-ups', durationMin: 45 });
const code = habit('code', { miniVersion: 'Fix one bug', priority: true, durationMin: 60 });
const lift = habit('lift'); // no mini version
const byId = { gym, code, lift };
const dayItems: PlanItem[] = [
  { habitId: 'gym', start: 420, duration: 45 },
  { habitId: 'code', start: 1200, duration: 60 },
  { habitId: 'lift', start: 1080, duration: 30 },
];
test('drained or low switches non-priority habits that have a mini version', () => {
  for (const energy of ['drained', 'low'] as const) {
    const { items, switched } = applyEnergy(dayItems, byId, energy);
    assert.deepEqual(switched, ['gym']);
    assert.deepEqual(items.find((i) => i.habitId === 'gym'), { habitId: 'gym', start: 420, duration: MINI_MINUTES, mini: true });
  }
});
test('priority habits never switch to mini', () => {
  const { items } = applyEnergy(dayItems, byId, 'drained');
  assert.equal(items.find((i) => i.habitId === 'code')!.mini, undefined);
  assert.equal(items.find((i) => i.habitId === 'code')!.duration, 60);
});
test('okay or great changes nothing', () => {
  for (const energy of ['okay', 'great'] as const) {
    const { items, switched } = applyEnergy(dayItems, byId, energy);
    assert.deepEqual(switched, []);
    assert.deepEqual(items, dayItems);
  }
});
test('a habit shorter than the mini length keeps its own length', () => {
  const short = habit('j', { miniVersion: 'One line', durationMin: 5 });
  const { items } = applyEnergy([{ habitId: 'j', start: 1350, duration: 5 }], { j: short }, 'low');
  assert.equal(items[0].duration, 5);
});
test('MINI tags are worked out from today’s check-in, not stored in the plan', () => {
  assert.deepEqual(effectiveItems(dayItems, byId, null), dayItems); // no check-in yet
  assert.deepEqual(effectiveItems(dayItems, byId, { day: WED, energy: 'low', useMini: false }), dayItems); // "Keep full plan"
  assert.deepEqual(effectiveItems(dayItems, byId, { day: WED, energy: 'great', useMini: true }), dayItems);
  const low = effectiveItems(dayItems, byId, { day: WED, energy: 'low', useMini: true });
  assert.deepEqual(low.filter((i) => i.mini).map((i) => i.habitId), ['gym']);
  assert.equal(dayItems[0].mini, undefined, 'the saved plan itself is never changed');
});

console.log('release 2.1: offline');
test('network failures are recognised as offline, other errors are not', () => {
  assert.equal(isOfflineError(new TypeError('Network request failed')), true);
  assert.equal(isOfflineError(new Error('Failed to fetch')), true);
  assert.equal(isOfflineError({ message: 'TypeError: Network request failed' }), true);
  assert.equal(isOfflineError(new Error('new row violates row-level security policy')), false);
  assert.equal(isOfflineError(null), false);
});

console.log('release 2.1: setup quiz');
const answers: QuizAnswers = {
  wakeTime: '06:30', weekendWakeTime: '08:00', sleepTime: '23:30',
  work: { label: 'College', startTime: '09:00', endTime: '16:30', weekdays: [1, 2, 3, 4, 5] },
  goals: '  Get stronger and ship side projects  ', targetWeight: 58,
  habits: { gym: { daysPerWeek: 5, coach: 'joey', priority: false }, code: { daysPerWeek: 6, coach: 'chandler', priority: true } },
};
test('quiz answers become a profile, a fixed block and updated habits', () => {
  const out = quizToSetup(answers, profile, [gym, code], []);
  assert.deepEqual(out.profile, {
    ...profile, wakeTime: '06:30', weekendWakeTime: '08:00', sleepTime: '23:30',
    goals: 'Get stronger and ship side projects', targetWeight: 58, onboarded: true,
  });
  assert.deepEqual(out.block, { label: 'College', startTime: '09:00', endTime: '16:30', weekdays: [1, 2, 3, 4, 5] });
  assert.equal(out.habits.find((h) => h.id === 'gym')!.daysPerWeek, 5);
  assert.equal(out.habits.find((h) => h.id === 'gym')!.coach, 'joey');
  assert.equal(out.habits.find((h) => h.id === 'code')!.priority, true);
});
test('re-running the quiz updates the same college block instead of adding another', () => {
  const existing: FixedBlock = { ...college, id: 'old', startTime: '08:00' };
  const out = quizToSetup(answers, profile, [gym], [existing]);
  assert.equal(out.block?.id, 'old');
  assert.equal(out.block?.startTime, '09:00');
});
test('no college or work hours means no block, blank goals become null', () => {
  const out = quizToSetup({ ...answers, work: null, goals: '   ', targetWeight: null }, profile, [], []);
  assert.equal(out.block, null);
  assert.equal(out.profile.goals, null);
});
test('the quiz catches impossible answers', () => {
  assert.equal(quizProblems(answers), null);
  assert.match(quizProblems({ ...answers, sleepTime: '06:00' })!, /sleep/i);
  assert.match(quizProblems({ ...answers, work: { ...answers.work!, endTime: '08:00' } })!, /end/i);
  assert.match(quizProblems({ ...answers, work: { ...answers.work!, weekdays: [] } })!, /day/i);
  assert.match(quizProblems({ ...answers, wakeTime: '7am' })!, /time/i);
});

console.log('release 2.1: stickers');
const sticker = (id: string, season: number | null = null): Sticker => ({
  id, path: `me/${id}.jpg`, season, title: null, creator: null, license: 'cc0', sourceUrl: null, createdAt: '2026-12-01T00:00:00Z',
});
const pack = [sticker('a'), sticker('b'), sticker('c', 2), sticker('d', 2), sticker('e')];
test('same day gives the same sticker, whatever order they load in', () => {
  const first = stickerForDay(pack, WED, 1);
  assert.ok(first);
  assert.equal(stickerForDay([...pack].reverse(), WED, 1)?.id, first.id);
});
test('different days spread across the collection', () => {
  const seen = new Set(Array.from({ length: 30 }, (_, i) => stickerForDay(pack, addDays(WED, i), 1)?.id));
  assert.ok(seen.size >= 3, `only ${seen.size} different stickers in 30 days`);
});
test('the current season’s stickers are preferred', () => {
  for (let i = 0; i < 20; i++) assert.equal(stickerForDay(pack, addDays(WED, i), 2)?.season, 2);
});
test('no stickers means null', () => {
  assert.equal(stickerForDay([], WED, 1), null);
});
test('sticker search asks for large, free-licensed, non-mature images', () => {
  const url = new URL(stickerSearchUrl('coffee cup', { transparent: true, page: 2 }));
  assert.equal(url.origin + url.pathname, 'https://api.openverse.org/v1/images/');
  assert.equal(url.searchParams.get('q'), 'coffee cup');
  assert.equal(url.searchParams.get('license'), 'cc0,pdm,by');
  assert.equal(url.searchParams.get('size'), 'large');
  assert.equal(url.searchParams.get('extension'), 'png');
  assert.equal(url.searchParams.get('mature'), 'false');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(new URL(stickerSearchUrl('cat', { transparent: false, page: 1 })).searchParams.get('extension'), null);
});
test('searches for the show, its characters or cast are blocked', () => {
  for (const q of ['Friends TV show', 'monica geller', 'Central Perk', 'Jennifer Aniston', 'chandler bing', 'MATTHEW PERRY']) {
    assert.equal(isBlockedQuery(q), true, q);
  }
  for (const q of ['coffee cup', 'orange couch', 'sunflower', 'cat']) assert.equal(isBlockedQuery(q), false, q);
});

console.log('phase 3: money');
const txn = (amount: number, category: string, txnDate: string, kind: 'expense' | 'income' = 'expense'): Transaction => ({
  id: `${category}-${txnDate}-${amount}`, kind, amount, category, note: null, txnDate, source: 'manual',
});
const dec = [txn(420, 'Food', '2026-12-16'), txn(300, 'Transport', '2026-12-15'), txn(3400, 'Fun', '2026-12-03'),
  txn(500, 'Food', '2026-11-30'), txn(40000, 'Salary', '2026-12-01', 'income')];
test('month key is the local YYYY-MM of a day', () => {
  assert.equal(monthKey('2026-12-16'), '2026-12');
});
test('month totals count only that month, expenses and income apart', () => {
  const t = monthTotals(dec, '2026-12');
  assert.equal(t.spent, 4120);
  assert.equal(t.income, 40000);
  assert.deepEqual(t.byCategory.map((c) => c.category), ['Fun', 'Food', 'Transport']); // biggest first
  assert.equal(t.byCategory[1].amount, 420);
});
test('left to spend never goes below zero', () => {
  assert.equal(leftToSpend(4120, 40000), 35880);
  assert.equal(leftToSpend(50000, 40000), 0);
});
test('pace compares share spent with share of the month gone', () => {
  assert.equal(paceCheck(21550, 40000, '2026-12-16').status, 'on pace');      // 54% spent, 52% of month
  assert.equal(paceCheck(30000, 40000, '2026-12-10').status, 'ahead');        // 75% spent, 32% of month
  assert.equal(paceCheck(41000, 40000, '2026-12-20').status, 'over');
  assert.equal(paceCheck(100, 0, '2026-12-20').status, 'no budget');
  const p = paceCheck(21550, 40000, '2026-12-16');
  assert.equal(p.day, 16); assert.equal(p.daysInMonth, 31); assert.equal(p.percent, 54);
});
test('budget rows show spent against limit, over ones flagged', () => {
  const rows = budgetRows(monthTotals(dec, '2026-12'), [{ category: 'Food', amount: 8000 }, { category: 'Fun', amount: 3000 }]);
  const fun = rows.find((r) => r.category === 'Fun')!;
  assert.equal(fun.over, true); assert.equal(fun.overBy, 400); assert.equal(fun.fraction, 1);
  const food = rows.find((r) => r.category === 'Food')!;
  assert.equal(food.over, false); assert.equal(food.spent, 420);
  assert.ok(rows.some((r) => r.category === 'Transport' && r.limit === null)); // spent but no budget yet
  const cleared = budgetRows(monthTotals(dec, '2026-12'), [{ category: 'Fun', amount: 0 }]).find((r) => r.category === 'Fun')!;
  assert.equal(cleared.limit, null); assert.equal(cleared.over, false); // 0 = cleared, not 'over'
});
test('every ₹500 saved earns 10 cups', () => {
  assert.equal(savingsCups(499), 0);
  assert.equal(savingsCups(6500), 130);
});
test('next renewal rolls monthly and yearly dates forward past today', () => {
  const sub = (cycle: 'monthly' | 'yearly' | 'once', nextDate: string): Subscription => ({ id: 's', name: 's', amount: 119, cycle, nextDate });
  assert.equal(nextRenewal(sub('monthly', '2026-11-22'), '2026-12-16'), '2026-12-22');
  assert.equal(nextRenewal(sub('monthly', '2026-12-22'), '2026-12-16'), '2026-12-22');
  assert.equal(nextRenewal(sub('monthly', '2026-01-31'), '2026-02-10'), '2026-02-28'); // short month
  assert.equal(nextRenewal(sub('yearly', '2025-01-03'), '2026-12-16'), '2027-01-03');
  assert.equal(nextRenewal(sub('once', '2026-12-02'), '2026-12-16'), null);
  assert.deepEqual(renewalsDue([sub('monthly', '2026-12-18')], '2026-12-16', 2).map((r) => r.date), ['2026-12-18']);
  assert.equal(renewalsDue([sub('monthly', '2026-12-19')], '2026-12-16', 2).length, 0);
});
test('monthly cost turns yearly into a twelfth and skips one-time', () => {
  const s = (amount: number, cycle: 'monthly' | 'yearly' | 'once'): Subscription => ({ id: 'x', name: 'x', amount, cycle, nextDate: '2026-12-22' });
  assert.equal(monthlyCost([s(119, 'monthly'), s(1200, 'yearly'), s(499, 'once')]), 219);
});
test('rupees use Indian digit grouping', () => {
  assert.equal(formatRupees(18450), '₹18,450');
  assert.equal(formatRupees(1234567), '₹12,34,567');
  assert.equal(formatRupees(99.5), '₹99.50');
  assert.equal(formatRupees(-420), '−₹420');
});
test('category labels are two letters', () => {
  assert.equal(shortLabel('Food'), 'Fd'); assert.equal(shortLabel('Transport'), 'Tr'); assert.equal(shortLabel('Gym'), 'Gy');
});
test('Rachel talks about the biggest problem first', () => {
  const t = monthTotals(dec, '2026-12');
  assert.match(rachelMoneyLine(t, budgetRows(t, [{ category: 'Fun', amount: 3000 }])), /Fun is over budget by ₹400/);
  assert.match(rachelMoneyLine(monthTotals([], '2026-12'), []), /Nothing spent yet/);
});

console.log('phase 3: stats');
const plan = (planDate: string, items: [string, number][]): DayPlan => ({
  id: planDate, planDate, version: 1, source: 'auto', createdAt: `${planDate}T06:00:00Z`,
  items: items.map(([habitId, start]) => ({ habitId, start, duration: 30 })),
});
// Mon 14 – Wed 16 Dec: gym at 7:00 every day, drawing at 20:00 every day.
const sPlans = ['2026-12-12', '2026-12-14', '2026-12-15', '2026-12-16'].map((d) => plan(d, [['gym', 420], ['draw', 1200]]));
const sLogs = [
  log('gym', '2026-12-12'), log('gym', '2026-12-14', { durationSec: 2700 }), log('gym', '2026-12-15', { durationSec: 3600 }),
  log('gym', '2026-12-16'), log('draw', '2026-12-15'),
];
const sHabits = { gym: habit('gym'), draw: habit('draw') };
test('periods: week is the last 7 days, month starts on the 1st', () => {
  const w = periods('week', WED, sLogs);
  assert.deepEqual(w.now, { from: '2026-12-10', to: WED });
  assert.deepEqual(w.before, { from: '2026-12-03', to: '2026-12-09' });
  const m = periods('month', WED, sLogs);
  assert.deepEqual(m.now, { from: '2026-12-01', to: WED });
  assert.deepEqual(m.before, { from: '2026-11-01', to: '2026-11-30' });
});
test('season starts the day the cups crossed into it', () => {
  const big = [log('a', '2026-11-01', { cups: 300 }), log('a', '2026-11-05', { cups: 150 }), log('a', '2026-11-09', { cups: 10 })];
  assert.equal(seasonStart(big, WED), '2026-11-05'); // 450 total → season 2 began when it passed 400
  assert.equal(seasonStart([log('a', '2026-11-03', { cups: 5 })], WED), '2026-11-03');
});
test('showed up = planned habits done ÷ planned', () => {
  assert.equal(showedUp(sPlans, sLogs, { from: '2026-12-14', to: WED }), 67); // 4 of 6
  assert.equal(showedUp([], sLogs, { from: '2026-12-14', to: WED }), null);
});
test('month calendar starts on Monday and shades by how much was done', () => {
  const cells = monthCells(sPlans, sLogs, WED);
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].day, null); // 1 Dec 2026 is a Tuesday: one blank Monday
  assert.equal(cells[1].day, '2026-12-01');
  const lvl = (d: string) => cells.find((c) => c.day === d)!.level;
  assert.equal(lvl('2026-12-15'), 3); // both done
  assert.equal(lvl('2026-12-14'), 2); // half
  assert.equal(lvl('2026-12-02'), 0); // nothing
  assert.equal(lvl('2026-12-20'), -1); // future
});
test('hours by habit add timer time, biggest first', () => {
  const h = hoursByHabit(sLogs, sHabits, { from: '2026-12-01', to: WED });
  assert.deepEqual(h, [{ habitId: 'gym', hours: 1.8 }]); // 45 + 60 min; untimed logs add nothing
});
test('best slot needs 3+ planned and picks the highest rate', () => {
  assert.deepEqual(bestSlot(sPlans, sLogs, { from: '2026-12-01', to: WED }), { label: '6–8 AM', percent: 100 });
  assert.equal(slotLabel(20), '8–10 PM');
  assert.equal(slotLabel(10), '10 AM–12 PM');
  assert.equal(bestSlot(sPlans.slice(0, 2), sLogs, { from: '2026-12-01', to: WED }), null);
});
test('most skipped counts only past days and names the usual weekday', () => {
  const m = mostSkipped(sPlans, sLogs, { from: '2026-12-01', to: WED }, WED);
  assert.equal(m?.habitId, 'draw'); // missed Sat 12 and Mon 14 (today doesn't count yet)
  assert.ok(['Saturdays', 'Mondays'].includes(m!.weekday));
});

console.log('phase 3: home');
test('week strip runs Monday to Sunday: done, today, empty', () => {
  const strip = weekStrip([log('a', '2026-12-14'), log('a', '2026-12-15'), log('a', '2026-12-16')], WED);
  assert.deepEqual(strip.map((d) => d.label).join(''), 'MTWTFSS');
  assert.deepEqual(strip.map((d) => d.state), ['done', 'done', 'today', 'empty', 'empty', 'empty', 'empty']);
});
test('weight journey compares the latest weigh-in with the first this month', () => {
  const kg = habit('w', { unit: 'kg' });
  const w = (d: string, amount: number) => log('w', d, { amount, loggedAt: `${d}T07:00:00Z` });
  assert.deepEqual(weightJourney([w('2026-11-28', 80), w('2026-12-01', 79.3), w('2026-12-15', 76.9)], [kg], WED), { change: -2.4, since: '1 Dec' });
  assert.equal(weightJourney([w('2026-12-01', 79)], [kg], WED), null);
});

console.log('phase 3: history');
test('plan vs actual: on time, late, partial, moved by you, skipped', () => {
  const v1 = plan('2026-12-14', [['gym', 420], ['code', 1200], ['bad', 1110], ['gtr', 1290], ['mkt', 1050]]);
  const v2: DayPlan = { ...plan('2026-12-14', [['gym', 420], ['code', 1200], ['bad', 1110], ['gtr', 1320], ['mkt', 1050]]), version: 2, source: 'user' };
  v2.items = v2.items.map((i) => (i.habitId === 'code' ? { ...i, duration: 65 } : i));
  const at = (h: number, m: number) => `2026-12-14T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00`;
  const L = (id: string, t: string, extra: Partial<LogEntry> = {}) => log(id, '2026-12-14', { loggedAt: t, ...extra });
  const dayLogs = [L('gym', at(7, 5), { durationSec: 3000 }), L('code', at(20, 10), { durationSec: 3000 }), L('bad', at(19, 15)), L('gtr', at(22, 0), { durationSec: 1800 })];
  const hb = { gym: habit('gym'), code: habit('code'), bad: habit('bad', { unit: 'times' }), gtr: habit('gtr'), mkt: habit('mkt') };
  const minuteOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  const r = historyRows([v1, v2], dayLogs, hb, minuteOf);
  const st = (id: string) => r.rows.find((x) => x.habitId === id)!.status;
  assert.equal(st('gym'), 'Done · 50 min');
  assert.equal(st('code'), 'Done · 50 of 65 min');
  assert.equal(st('bad'), 'Moved 45 min later');
  assert.equal(st('gtr'), 'Moved by you · 30 min');
  assert.equal(st('mkt'), 'Skipped');
  assert.deepEqual([r.done, r.moved, r.skipped], [4, 3, 1]);
  assert.equal(shortTime(1290), '9:30');
});

console.log('phase 3: café');
const buy = (cups: number): Purchase => ({ id: String(Math.random()), rewardId: null, name: 'x', cups, kind: 'treat', createdAt: '' });
test('cup balance is earned minus spent, never below zero', () => {
  assert.equal(cupBalance(1240, [buy(150), buy(300)]), 790);
  assert.equal(cupBalance(100, [buy(150)]), 0);
  assert.equal(BREAK_PASS_COST, 150);
});
test('cups this week count the last 7 days only', () => {
  assert.equal(cupsThisWeek([log('a', WED, { cups: 5 }), log('a', addDays(WED, -6), { cups: 3 }), log('a', addDays(WED, -7), { cups: 9 })], WED), 8);
});
test('a Break day pass saves the latest missed day, and the streak runs through it', () => {
  const logs = [log('g', WED), log('g', addDays(WED, -1)), log('g', addDays(WED, -3)), log('g', addDays(WED, -4))];
  assert.equal(currentStreak(logs, undefined, WED), 2);
  const day = breakPassDay(logs, new Set(), null, WED);
  assert.equal(day, addDays(WED, -2));
  assert.equal(currentStreak(logs, undefined, WED, new Set([day!])), 5);
  assert.equal(bestStreak(logs, undefined, new Set([day!])), 5);
});
test('no pass is offered before you started, or when there is no gap', () => {
  const logs = [log('g', addDays(WED, -1))];
  assert.equal(breakPassDay(logs, new Set(), addDays(WED, -1), WED), null);
  const week = [1, 2, 3, 4, 5, 6, 7].map((i) => log('g', addDays(WED, -i)));
  assert.equal(breakPassDay(week, new Set(), null, WED), null);
});
test('mode days and passes both count as saved days', () => {
  const exam: Mode = { id: 'm', kind: 'exam', fromDay: '2026-12-20', toDay: '2026-12-22' };
  assert.deepEqual([...modeDays([exam])], ['2026-12-20', '2026-12-21', '2026-12-22']);
  assert.equal(savedDays(['2026-12-01'], [exam]).size, 4);
});
test('badges: the highest step reached per habit, then the closest next one as "?"', () => {
  const b = badges({ g: 34, gym: 52, c: 88 }, [habit('g', { name: 'Guitar' }), habit('gym', { name: 'Gym' }), habit('c', { name: 'Coding' })]);
  assert.deepEqual(b.filter((x) => x.earned).map((x) => x.title), ['The One With 50 Days of Coding', 'The One With 50 Days of Gym', 'The One With 30 Days of Guitar']);
  const next = b[b.length - 1];
  assert.equal(next.earned, false);
  assert.equal(next.title, 'The One With 100 Days of Coding');
});

console.log('phase 3: recap');
test('recap week is last Monday to Sunday, or this week on Sunday evening', () => {
  assert.deepEqual(recapWeek(WED, false), { from: '2026-12-07', to: '2026-12-13' });
  assert.deepEqual(recapWeek('2026-12-20', true), { from: '2026-12-14', to: '2026-12-20' });
  assert.equal(showRecapCard(0, 19 * 60), true);
  assert.equal(showRecapCard(0, 9 * 60), false);
  assert.equal(showRecapCard(3, 19 * 60), false);
});
test('recap numbers: days, hours, cups, best day, MVP and comeback', () => {
  const hb = { c: habit('c', { name: 'Coding' }), d: habit('d', { name: 'Drawing', unit: 'times', logType: 'tap' }) };
  const logs = [
    log('c', '2026-12-08', { durationSec: 3600, cups: 3 }), log('c', '2026-12-09', { durationSec: 1800, cups: 2 }),
    log('d', '2026-12-09', { cups: 1 }), log('c', '2026-12-02', { durationSec: 600 }),
  ];
  const r = recapNumbers(logs, [], hb, '2026-12-07', '2026-12-13');
  assert.equal(r.daysShowedUp, 2);
  assert.equal(r.hours, 1.5);
  assert.equal(r.cups, 6);
  assert.deepEqual(r.bestDay, { day: '2026-12-09', count: 2 });
  assert.equal(r.mvp, 'Coding');
  assert.equal(r.comeback, 'Drawing');
});

console.log('phase 3: plan that adapts');
const atMin = (day: string, m: number) => `${day}T${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00`;
const minuteOfIso = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
test('suggests the time you actually do it, the real length, and an extra day', () => {
  const g = habit('g', { name: 'Guitar', preferredTime: '18:00', durationMin: 30, daysPerWeek: 3 });
  const logs = [1, 2, 3, 4, 8, 9, 10, 11].map((i) => log('g', addDays(WED, -i), { loggedAt: atMin(addDays(WED, -i), 22 * 60 + 15), durationSec: 45 * 60 }));
  const c = suggestChanges([g], logs, WED, minuteOfIso);
  assert.deepEqual(c.map((x) => x.kind), ['time', 'duration', 'days']);
  assert.equal(c[0].kind === 'time' && c[0].to, '21:30');
  assert.equal(c[1].kind === 'duration' && c[1].to, 45);
  const changed = c.reduce(applyChange, g);
  assert.deepEqual([changed.preferredTime, changed.durationMin, changed.daysPerWeek], ['21:30', 45, 4]);
  assert.match(monicaSummary(c), /^Guitar moves to 9:30 PM .*, guitar goes up to 45 min, and guitar gets 4 days a week\.$/);
});
test('no suggestions from fewer than 3 logs, or when the plan already fits', () => {
  const g = habit('g', { preferredTime: '22:00', durationMin: 30 });
  assert.deepEqual(suggestChanges([g], [log('g', WED)], WED, minuteOfIso), []);
  const fits = [1, 2, 3].map((i) => log('g', addDays(WED, -i), { loggedAt: atMin(addDays(WED, -i), 22 * 60 + 30), durationSec: 30 * 60 }));
  assert.deepEqual(suggestChanges([g], fits, WED, minuteOfIso), []);
  assert.match(monicaSummary([]), /Nothing to change/);
});
test('catch up lists yesterday’s planned habits with no log', () => {
  assert.deepEqual(missedYesterday(['a', 'b', 'c'], [log('b', '2026-12-15')], '2026-12-15'), ['a', 'c']);
});
test('modes shape the plan: sick day plans nothing, exam mode keeps priorities', () => {
  const hs = [habit('a', { priority: true }), habit('b')];
  assert.equal(buildDayPlan(hs, profile, [], WED, { mode: 'sick' }).items.length, 0);
  assert.deepEqual(buildDayPlan(hs, profile, [], WED, { mode: 'exam' }).items.map((i) => i.habitId), ['a']);
});
test('calendar events block time like college does', () => {
  const h = habit('a', { preferredTime: '18:00', durationMin: 60 });
  const plan = buildDayPlan([h], profile, [], WED, { events: [{ start: 17 * 60, end: 18 * 60 + 30, label: 'Dentist' }] });
  assert.equal(plan.items[0].start, 18 * 60 + 30);
});

console.log('phase 3: goals + insights');
test('weight prediction: trend line, arrival day, early or late', () => {
  const pts = [{ day: '2026-11-16', kg: 79 }, { day: '2026-12-01', kg: 78 }, { day: '2026-12-16', kg: 77 }];
  const t = weightTrend(pts)!;
  assert.ok(Math.abs(t.slopePerDay - -1 / 15) < 1e-9);
  assert.equal(predictDay(t, 74, WED), addDays(WED, 45));
  assert.equal(predictDay(t, 80, WED), null);
  assert.equal(earlyLate('2027-03-14', '2027-06-30'), 'four months early');
  assert.equal(earlyLate('2027-07-14', '2027-06-30'), 'two weeks late');
  assert.equal(weightTrend(pts.slice(0, 2)), null);
});
test('insights: longer sessions on days with another habit, and the time it sticks', () => {
  const hb = { c: habit('c', { name: 'Coding' }), g: habit('g', { name: 'Gym', logType: 'tap', unit: 'times' }) };
  const logs: LogEntry[] = [];
  for (let i = 1; i <= 8; i++) {
    const d = addDays(WED, -i);
    const gym = i <= 4;
    logs.push(log('c', d, { durationSec: (gym ? 65 : 50) * 60, loggedAt: atMin(d, 21 * 60 + 35 + (gym ? 65 : 50)) }));
    if (gym) logs.push(log('g', d, { loggedAt: atMin(d, 7 * 60) }));
  }
  const out = insights(logs, hb, minuteOfIso);
  assert.ok(out.some((x) => x.text === 'You do coding 30% longer on days you do gym.'));
  assert.ok(out.some((x) => x.text === 'Coding sticks best at 9:30 PM: 8 of 8 done there.'));
});

console.log('phase 3: internship');
test('problems per difficulty and this week; applications per stage', () => {
  const p = (difficulty: 'easy' | 'medium' | 'hard', solvedOn: string) => ({ id: solvedOn + difficulty, difficulty, solvedOn });
  assert.deepEqual(dsaSummary([p('easy', WED), p('hard', '2026-12-14'), p('medium', '2026-12-13')], WED), { total: 3, easy: 1, medium: 1, hard: 1, thisWeek: 2 });
  const a = (stage: Application['stage']): Application => ({ id: stage, company: 'x', role: 'y', stage, stageDate: WED });
  const pl = pipeline([a('applied'), a('applied'), a('interview'), a('rejected')]);
  assert.deepEqual([pl.wishlist, pl.applied, pl.interview, pl.offer, pl.rejected], [0, 2, 1, 0, 1]);
});

console.log('phase 3: automatic logging');
test('bank SMS: debits become expenses with a merchant and category', () => {
  const a = parseBankSms('Rs.420.00 debited from A/c XX1234 to ZOMATO LTD on 16-12-26. UPI Ref 6352. Not you? Call 1800')!;
  assert.deepEqual([a.amount, a.merchant, a.kind, a.category], [420, 'Zomato', 'expense', 'Food']);
  const b = parseBankSms('You have sent INR 1,250.50 to uber.india@axisbank via UPI on 15-Dec')!;
  assert.deepEqual([b.amount, b.merchant, b.category], [1250.5, 'Uber', 'Transport']);
  const c = parseBankSms('₹120 spent at METRO RAIL CORP using card XX99 on 16Dec. Avl bal Rs 5,000')!;
  assert.deepEqual([c.amount, c.category], [120, 'Transport']);
});
test('bank SMS: credits are income; OTPs, reminders and failed payments are ignored', () => {
  const inc = parseBankSms('Rs 5000 credited to your A/c XX12 from DAD on 01-12. Avl bal Rs 9000')!;
  assert.deepEqual([inc.kind, inc.amount, inc.merchant], ['income', 5000, 'Dad']);
  assert.equal(parseBankSms('123456 is your OTP for a payment of Rs 499 at Amazon'), null);
  assert.equal(parseBankSms('Your Rs 649 Netflix payment is due on 20 Dec'), null);
  assert.equal(parseBankSms('Payment of Rs 300 to Swiggy failed'), null);
  assert.equal(parseBankSms('Hey are we still on for dinner?'), null);
  assert.equal(looksLikeBankSender('AX-HDFCBK'), true);
  assert.equal(looksLikeBankSender('+919876543210'), false);
});
test('merchant names and categories are tidied', () => {
  assert.equal(cleanMerchant('swiggy.instamart@axl'), 'Swiggy Instamart');
  assert.equal(cleanMerchant('BOOKMYSHOW PVT LTD'), 'Bookmyshow');
  assert.equal(guessCategory('Spotify'), 'Bills');
  assert.equal(guessCategory('Leetcode'), 'Courses');
  assert.equal(guessCategory('Somewhere new'), 'Other');
  assert.equal(moneyLabel({ amount: 420, merchant: 'Zomato', kind: 'expense', category: 'Food', subscription: false }), '−₹420 · Zomato');
});
test('receipt emails: sender, amount, subscription; promos and refunds skipped', () => {
  const r = parseReceipt('Spotify <no-reply@spotify.com>', 'Your Spotify Premium receipt', 'Thanks for your payment of ₹119.00 for Premium Individual')!;
  assert.deepEqual([r.amount, r.merchant, r.category, r.subscription], [119, 'Spotify', 'Bills', true]);
  assert.equal(senderName('no-reply@swiggy.in'), 'Swiggy');
  assert.equal(parseReceipt('Myntra <hi@myntra.com>', 'Flat 50% off! Sale ends tonight', 'Orders over Rs 999'), null);
  assert.equal(parseReceipt('Amazon <x@amazon.in>', 'Refund processed for your order', 'Rs 499 refunded'), null);
});
test('bank alert emails: payee, amount, debit or credit', () => {
  const from = 'canarabank@canarabank.com';
  const snippet = 'Dear Customer, Thanking you for banking with Canara Bank. An amount of INR 50.00 has been DEBITED on 07/12/26 from your account XXX123 to RAVI KUMAR with UPI Ref No.:111122223333. Total Available Balance INR 1,386.06.';
  const r = parseEmail(from, 'UPI/IMPS/MB Transaction Alert', snippet)!;
  assert.deepEqual([r.amount, r.kind, r.merchant], [50, 'expense', 'Ravi Kumar']);
  const c = parseEmail(from, 'Transaction Alert', 'Dear Customer, An amount of INR 1,200.00 has been CREDITED to your account XXX123 from ASHA via UPI.')!;
  assert.deepEqual([c.amount, c.kind], [1200, 'income']);
  // Receipts still go through the receipt rules; a bank's offer email is not a payment.
  assert.equal(parseEmail('Spotify <no-reply@spotify.com>', 'Your Spotify Premium receipt', 'Thanks for your payment of ₹119.00')!.merchant, 'Spotify');
  assert.equal(parseEmail(from, 'Special offer on home loans', 'Get loans up to INR 50,00,000 at low rates'), null);
});
test('the same payment from SMS and email is one payment', () => {
  assert.equal(isSamePayment({ amount: 119, day: '2026-12-16' }, { amount: 119, day: '2026-12-17' }), true);
  assert.equal(isSamePayment({ amount: 119, day: '2026-12-10' }, { amount: 119, day: '2026-12-17' }), false);
});
test('health records become logs for the habits you picked', () => {
  const gym = habit('gym', { name: 'Gym', unit: 'min' });
  const steps = habit('st', { name: 'Steps', unit: 'steps', logType: 'amount' });
  const kgH = habit('w', { name: 'Weight', unit: 'kg', logType: 'amount' });
  const map = guessHealthMap([gym, steps, kgH]);
  assert.deepEqual(map, { exercise: 'gym', steps: 'st', sleep: undefined, weight: 'w' });
  const hb = { gym, st: steps, w: kgH };
  const logs = healthToLogs([
    { extId: 'e1', kind: 'exercise', day: WED, at: `${WED}T07:52:00Z`, minutes: 52 },
    { extId: 'e2', kind: 'exercise', day: WED, at: `${WED}T09:00:00Z`, minutes: 6 },
    { extId: 'steps:2026-12-15', kind: 'steps', day: '2026-12-15', at: '2026-12-15T23:59:00Z', steps: 8420 },
    { extId: 'steps:2026-12-16', kind: 'steps', day: WED, at: `${WED}T10:00:00Z`, steps: 3000 },
    { extId: 'w1', kind: 'weight', day: WED, at: `${WED}T07:00:00Z`, kg: 76.94 },
    { extId: 's1', kind: 'sleep', day: WED, at: `${WED}T06:30:00Z`, minutes: 420 },
  ], map, hb, WED);
  assert.deepEqual(logs.map((l) => l.label), ['Gym · 52 min', 'Steps · 8,420 steps', 'Weight · 76.9 kg']);
  assert.equal(logs[0].durationSec, 52 * 60);
});

test('steps card: today against the steps habit goal, or 8,000', () => {
  assert.deepEqual(stepsSummary(6000, 10000), { steps: 6000, goal: 10000, progress: 0.6, left: 4000, reached: false });
  assert.deepEqual(stepsSummary(9000, null), { steps: 9000, goal: 8000, progress: 1, left: 0, reached: true });
});
test('health is read on every return to the app, payments at most every 10 minutes', () => {
  const t = 1_000_000_000;
  assert.deepEqual(syncDue({ health: t - 90_000, money: t - 5 * 60_000 }, t), { health: true, money: false });
  assert.deepEqual(syncDue({ health: t - 20_000, money: t - 11 * 60_000 }, t), { health: false, money: true });
  assert.deepEqual(syncDue({ health: 0, money: 0 }, t), { health: true, money: true });
});

console.log('stats: one page');
test('goal summaries: count, checklist and weight with a prediction', () => {
  const count = goalSummary({ id: 'c', kind: 'count', title: 'Learn 5 songs', target: 5, progress: 2, dueDate: null, habitId: null, items: [] }, [], WED);
  assert.deepEqual([count.fraction, count.right, count.line], [0.4, '2 of 5', '3 to go']);
  const list = goalSummary({ id: 'l', kind: 'checklist', title: 'DSA', target: null, progress: 0, dueDate: null, habitId: null,
    items: [{ text: 'a', done: true }, { text: 'b', done: false }, { text: 'c', done: true }, { text: 'd', done: false }] }, [], WED);
  assert.deepEqual([list.fraction, list.right], [0.5, '2 of 4']);
  const kgLogs = [0, 7, 14].map((i) => log('w', addDays(WED, i - 14), { amount: 80 - i / 7 }));
  const w = goalSummary({ id: 'w', kind: 'weight', title: 'Weight', target: 76, progress: 0, dueDate: null, habitId: 'w', items: [] }, kgLogs, WED);
  assert.equal(w.right, '78 kg now');
  assert.equal(w.fraction, 0.5); // 80 → 78 of the way to 76
  assert.match(w.line, /reach 76 kg around/);
});
test('money in a stretch: spent, income, biggest categories first', () => {
  const t = (amount: number, category: string, txnDate: string, kind: 'expense' | 'income' = 'expense') => ({ id: `${amount}${category}`, kind, amount, category, note: null, txnDate, source: 'manual' });
  const m = moneyInPeriod([t(100, 'Food', WED), t(300, 'Bills', WED), t(50, 'Food', addDays(WED, -1)), t(1000, 'Other', WED, 'income'), t(999, 'Food', addDays(WED, -30))], { from: addDays(WED, -6), to: WED });
  assert.deepEqual([m.spent, m.income, m.byCategory.map((c) => c.category)], [450, 1000, ['Bills', 'Food']]);
});
test('steps: Health Connect days win over logged days; average, best, goal days', () => {
  const st = habit('st', { unit: 'steps', logType: 'amount' });
  const days = stepsByDay([log('st', addDays(WED, -2), { amount: 4000 }), log('st', addDays(WED, -1), { amount: 1 })], st.id,
    [{ day: addDays(WED, -1), steps: 9000 }, { day: WED, steps: 3000 }], { from: addDays(WED, -2), to: WED });
  assert.deepEqual(days.map((d) => d.steps), [4000, 9000, 3000]);
  assert.deepEqual(stepsStats(days, 8000), { total: 16000, avg: 5333, best: { day: addDays(WED, -1), steps: 9000 }, daysHit: 1 });
});
test('workouts, sleep and weight in a stretch', () => {
  const gym = habit('gym', { unit: 'min' });
  const p = { from: addDays(WED, -6), to: WED };
  assert.deepEqual(habitSessions([log('gym', WED, { durationSec: 3000 }), log('gym', addDays(WED, -1), { amount: 40 }), log('gym', addDays(WED, -9), { amount: 40 })], gym, p), { sessions: 2, minutes: 90 });
  const sleep = habit('sl', { unit: 'hours', logType: 'amount' });
  assert.equal(sleepAverage([log('sl', WED, { amount: 7 }), log('sl', addDays(WED, -1), { amount: 8 })], sleep, p), 7.5);
  assert.deepEqual(weightChange([log('w', addDays(WED, -5), { amount: 80 }), log('w', WED, { amount: 79.4 })], 'w', p), { from: 80, to: 79.4, change: -0.6 });
  assert.equal(weightChange([log('w', WED, { amount: 79 })], 'w', p), null);
});

test('one habit: measure, day and week series, totals', () => {
  const gym = habit('gym', { unit: 'min', daysPerWeek: 4 });
  const tap = habit('j', { unit: '', logType: 'tap' });
  const ls = [log('gym', WED, { durationSec: 3600 }), log('gym', addDays(WED, -1), { amount: 30 }), log('gym', addDays(WED, -8), { amount: 60 })];
  assert.equal(habitMeasure(gym, ls), 'minutes');
  assert.equal(habitMeasure(tap, []), 'count');
  assert.deepEqual(dailySeries(ls, gym, WED, 3).map((d) => d.value), [0, 30, 60]);
  // WED is Wednesday 16 Dec: this week starts Mon 14, last week Mon 7.
  assert.deepEqual(weeklySeries(ls, gym, WED, 2), [{ week: '2026-12-07', value: 60, days: 1 }, { week: '2026-12-14', value: 90, days: 2 }]);
  const t = habitTotals(ls, gym, WED);
  assert.deepEqual([t.total, t.sessions, t.perSession, t.activeDays, t.daysPerWeek, t.target, t.since, t.daysSince], [150, 3, 50, 3, 0.8, 4, '2026-12-08', 9]);
});
test('one habit: weekdays, time of day, planned vs done', () => {
  const ls = [log('gym', WED, { loggedAt: `${WED}T07:30:00` }), log('gym', addDays(WED, -7), { loggedAt: `${addDays(WED, -7)}T22:00:00` }), log('gym', addDays(WED, -1), { loggedAt: `${addDays(WED, -1)}T01:00:00` })];
  assert.deepEqual(weekdayCounts(ls, 'gym').map((d) => d.days), [0, 1, 2, 0, 0, 0, 0]);
  const minuteOf = (iso: string) => Number(iso.slice(11, 13)) * 60 + Number(iso.slice(14, 16));
  assert.deepEqual(timeOfDay(ls, 'gym', minuteOf).map((x) => x.count), [1, 0, 0, 2]);
  const plans = [plan(addDays(WED, -1), [['gym', 420]]), plan(addDays(WED, -2), [['gym', 420]]), plan(WED, [['gym', 420]])];
  assert.deepEqual(plannedDone(plans, ls, 'gym', WED), { planned: 2, kept: 1, skipped: 1, percent: 50 });
});

console.log('phase 3: celebrations');
test('a log celebrates a streak milestone, a badge, a finished day, or just dings', () => {
  const prev = [1, 2, 3, 4, 5, 6].map((i) => log('g', addDays(WED, -i)));
  const e = log('g', WED);
  assert.deepEqual(logCelebration([...prev, e], e, [], new Set(), WED).kind, 'streak');
  const d6 = [1, 2, 3, 4, 5, 6].map((i) => log('d', addDays(WED, -i - 10)));
  const e2 = log('d', WED);
  const r = logCelebration([...d6, log('x', WED), e2], e2, [], new Set(), WED, 'Drawing');
  assert.deepEqual(r, { kind: 'cheer', message: 'New episode: The One With 7 Days of Drawing' });
  const a = log('a', WED); const b = log('b', WED);
  assert.equal(logCelebration([log('z', addDays(WED, -9)), a, b], b, ['a', 'b'], new Set(), WED).kind, 'cheer');
  assert.equal(logCelebration([log('z', addDays(WED, -9)), a], a, ['a', 'b'], new Set(), WED).kind, 'done');
});

console.log('polish: errors and layout');
test('errors become plain words: offline, missing migration, expired sign-in, fallback', () => {
  assert.equal(friendlyError({ message: 'TypeError: Network request failed' }, 'Could not save.'), 'You’re offline. Try again when you have internet.');
  assert.equal(friendlyError({ code: 'PGRST205', message: "Could not find the table 'public.goals' in the schema cache" }, 'x'),
    'The database needs an update: run the latest file in supabase/migrations.');
  assert.equal(friendlyError({ code: '42P01', message: 'relation "goals" does not exist' }, 'x'), 'The database needs an update: run the latest file in supabase/migrations.');
  assert.equal(friendlyError({ message: 'JWT expired' }, 'x'), 'Your sign-in expired. Sign out and in again.');
  assert.equal(friendlyError({ code: '23514', message: 'new row violates check constraint' }, 'x'), 'One of the values is out of range. Check the form and try again.');
  assert.equal(friendlyError({ code: '42501', message: 'new row violates row-level security policy' }, 'x'), 'Not allowed. Sign out and in again.');
  assert.equal(friendlyError(new Error('duplicate key value violates unique constraint'), 'Could not save.'), 'Could not save.');
  assert.equal(friendlyError(null, 'Could not save.'), 'Could not save.');
  assert.equal(friendlyError('boom', 'Could not save.'), 'Could not save.');
});
test('the floating tab bar sits above the phone’s own bar, and content clears it', () => {
  const none = tabBarLayout(0);
  assert.equal(none.barBottom, 14);
  assert.equal(none.barTop, 14 + 66);
  assert.equal(none.contentBottom, none.barTop + 24);  // scroll content ends 24 px above the bar
  assert.equal(none.floatBottom, none.barTop + 10);    // a floating panel (Plan's mover) sits just above it
  const buttons = tabBarLayout(48);                    // 3-button navigation
  assert.equal(buttons.barBottom, 62);
  assert.equal(buttons.floatBottom, 48 + 14 + 66 + 10);
  assert.ok(buttons.contentBottom > buttons.floatBottom - 10);
  // A running timer adds its bar above the tab bar: floating panels and content move up by its height.
  const timing = tabBarLayout(0, true);
  assert.equal(timing.timerBottom, none.barTop + 8);
  assert.equal(timing.floatBottom, none.floatBottom + 56);
  assert.equal(timing.contentBottom, none.contentBottom + 56);
});
test('Home shows the most urgent notice first: check-in, inbox, recap, then mode', () => {
  const all = homeNotices({ checkin: true, toConfirm: 2, recap: true, mode: 'exam' });
  assert.deepEqual(all.map((n) => n.kind), ['checkin', 'inbox', 'recap', 'mode']);
  assert.equal(all[1].title, '2 to confirm in your inbox');
  assert.equal(homeNotices({ checkin: false, toConfirm: 1, recap: false, mode: null })[0].title, '1 to confirm in your inbox');
  assert.deepEqual(homeNotices({ checkin: false, toConfirm: 0, recap: false, mode: null }), []);
  assert.equal(homeNotices({ checkin: false, toConfirm: 0, recap: false, mode: 'sick' })[0].title, 'Sick day: rest, nothing is planned');
});

// ---------------------------------------------------------------- pay later (credit) SMS
test('credit: the provider comes from the sender id, or from a bank message naming it', () => {
  assert.deepEqual(creditProviderOf('JM-LZYPAY', 'anything'), { provider: 'lazypay', fromProvider: true });
  assert.deepEqual(creditProviderOf('AX-SNPMNT', 'anything'), { provider: 'snapmint', fromProvider: true });
  assert.deepEqual(creditProviderOf('VM-SLICEIT', 'anything'), { provider: 'slice', fromProvider: true });
  assert.deepEqual(creditProviderOf('AX-CANBNK', 'Rs.1240 debited from A/c XX12 to LAZYPAY'), { provider: 'lazypay', fromProvider: false });
  assert.equal(creditProviderOf('AX-HDFCBK', 'Rs.420 debited to ZOMATO'), null);
});
test('credit: due dates in the usual SMS shapes', () => {
  assert.equal(parseDueDate('is due on 05-Jan-2027', '2026-12-28'), '2027-01-05');
  assert.equal(parseDueDate('due by 5th Jan', '2026-12-28'), '2027-01-05');
  assert.equal(parseDueDate('Due date: 05/01/27', '2026-12-28'), '2027-01-05');
  assert.equal(parseDueDate('pay by Jan 7, 2027', '2026-12-28'), '2027-01-07');
  assert.equal(parseDueDate('due on 3 Dec', '2026-12-28'), '2026-12-03'); // already past: still this year
  assert.equal(parseDueDate('no date here', '2026-12-28'), null);
});
test('credit: a pay-later purchase is credit used AND an expense today', () => {
  const r = classifySms('JM-LZYPAY', 'Rs.420.00 spent at SWIGGY using your LazyPay account on 20-12-2026.', '2026-12-20');
  assert.deepEqual(r.credit, { provider: 'lazypay', kind: 'spend', amount: 420, dueDay: null, merchant: 'Swiggy' });
  assert.equal(r.money?.amount, 420);
  assert.equal(r.money?.kind, 'expense');
  assert.equal(r.money?.merchant, 'Swiggy · LazyPay');
  assert.equal(r.money?.category, 'Food');
});
test('credit: a bill reminder is a bill, never an expense', () => {
  const r = classifySms('AX-LZYPAY', 'Your LazyPay bill of Rs 1,240 is due on 05-Jan-2027. Pay now to avoid late fees.', '2026-12-28');
  assert.deepEqual(r.credit, { provider: 'lazypay', kind: 'bill', amount: 1240, dueDay: '2027-01-05', merchant: null });
  assert.equal(r.money, null);
  const emi = classifySms('VK-SNPMNT', 'Your Snapmint EMI of Rs.667 is due on 5th Jan.', '2026-12-28');
  assert.equal(emi.credit?.kind, 'bill');
  assert.equal(emi.credit?.amount, 667);
});
test('credit: a repayment marks it paid and is NOT income or a second expense', () => {
  const fromApp = classifySms('JM-LZYPAY', 'We have received your payment of Rs 1,240. Thank you!', '2027-01-03');
  assert.equal(fromApp.credit?.kind, 'repaid');
  assert.equal(fromApp.credit?.amount, 1240);
  assert.equal(fromApp.money, null);
  const fromBank = classifySms('AX-CANBNK', 'Rs.1240.00 debited from A/c XX12 to LAZYPAY on 03-01-27. UPI Ref 1234', '2027-01-03');
  assert.equal(fromBank.credit?.kind, 'repaid');
  assert.equal(fromBank.credit?.provider, 'lazypay');
  assert.equal(fromBank.money, null);
});
test('credit: OTPs and offers from a provider are skipped; a normal bank SMS passes through', () => {
  assert.deepEqual(classifySms('JM-LZYPAY', '123456 is your OTP for LazyPay. Do not share.', '2026-12-20'), { credit: null, money: null });
  assert.deepEqual(classifySms('JM-LZYPAY', 'Congratulations! Your LazyPay limit is increased to Rs 20,000.', '2026-12-20'), { credit: null, money: null });
  const bank = classifySms('AX-HDFCBK', 'Rs.420.00 debited from A/c XX12 to ZOMATO on 16-12-26', '2026-12-16');
  assert.equal(bank.credit, null);
  assert.equal(bank.money?.merchant, 'Zomato');
});
test('credit: a bill or purchase with a cashback line is still read; a pure ad is not', () => {
  assert.equal(classifySms('JM-LZYPAY', 'Your LazyPay bill of Rs 900 is due on 5 Jan. Repay early and get Rs 20 cashback!', '2026-12-28').credit?.kind, 'bill');
  assert.equal(classifySms('JM-LZYPAY', 'Rs.250 spent at ZEPTO using LazyPay. You earned a cashback reward!', '2026-12-28').credit?.kind, 'spend');
  assert.deepEqual(classifySms('JM-LZYPAY', 'Shop now, pay later! Get up to Rs 500 cashback on your first order with LazyPay.', '2026-12-28'), { credit: null, money: null });
});
test('credit: a Slice savings-account payment stays a normal bank expense', () => {
  const r = classifySms('VM-SLICEIT', 'Rs.200 sent to RAVI from your slice savings account via UPI', '2026-12-20');
  assert.equal(r.credit, null);
  assert.equal(r.money?.amount, 200);
  const card = classifySms('VM-SLICEIT', 'Rs.350 spent on your slice card at AMAZON', '2026-12-20');
  assert.equal(card.credit?.kind, 'spend');
  assert.equal(card.money?.merchant, 'Amazon · Slice');
});
test('credit: tracking starts from yesterday (20 Dec 2026)', () => {
  assert.equal(CREDIT_START_DAY, '2026-12-20');
});

const ce = (kind: CreditEvent['kind'], amount: number, day: string, extra: Partial<CreditEvent> = {}): CreditEvent => ({
  id: `${kind}-${day}-${amount}-${Math.random()}`, provider: 'lazypay', kind, amount, day, dueDay: null, merchant: null, extId: `sms:${Math.random()}`, source: 'sms', ...extra,
});
test('credit summary: used, then billed, then paid', () => {
  const spends = [ce('spend', 420, '2026-12-20'), ce('spend', 820, '2026-12-24')];
  const open = creditSummary(spends, '2026-12-28')[0];
  assert.equal(open.status, 'open');
  assert.equal(open.unbilled, 1240);
  assert.equal(open.usedThisMonth, 1240);
  assert.equal(creditLine(open, '2026-12-28'), '₹1,240 used · no bill yet');

  const billed = [...spends, ce('bill', 1240, '2027-01-01', { dueDay: '2027-01-05' })];
  const due = creditSummary(billed, '2027-01-02')[0];
  assert.equal(due.status, 'due');
  assert.equal(due.due, 1240);
  assert.equal(due.daysLeft, 3);
  assert.equal(creditLine(due, '2027-01-02'), '₹1,240 due 5 Jan · 3 days left');

  const late = creditSummary(billed, '2027-01-07')[0];
  assert.equal(late.status, 'overdue');
  assert.equal(creditLine(late, '2027-01-07'), '₹1,240 overdue since 5 Jan');

  const paid = creditSummary([...billed, ce('repaid', 1240, '2027-01-03')], '2027-01-07')[0];
  assert.equal(paid.status, 'paid');
  assert.equal(paid.paidDay, '2027-01-03');
  assert.equal(creditLine(paid, '2027-01-07'), 'Paid ₹1,240 on 3 Jan');
});
test('credit summary: a part payment is still due; one repayment seen twice counts once', () => {
  const bill = ce('bill', 1240, '2027-01-01', { dueDay: '2027-01-05' });
  const part = creditSummary([bill, ce('repaid', 500, '2027-01-02')], '2027-01-03')[0];
  assert.equal(part.status, 'due');
  assert.equal(part.paid, 500);
  assert.equal(creditLine(part, '2027-01-03'), '₹740 left of ₹1,240 · due 5 Jan');
  // Bank SMS and the app's own SMS for the same repayment: counted once.
  const twice = creditSummary([bill, ce('repaid', 600, '2027-01-02'), ce('repaid', 600, '2027-01-02')], '2027-01-03')[0];
  assert.equal(twice.paid, 600);
});
test('credit summary: overdue first, then due soonest, then open, then paid; one row per provider', () => {
  const rows = creditSummary([
    ce('repaid', 100, '2027-01-02', { provider: 'slice' }),
    ce('spend', 300, '2027-01-02', { provider: 'snapmint' }),
    ce('bill', 900, '2026-12-28', { provider: 'lazypay', dueDay: '2027-01-01' }),
  ], '2027-01-03');
  assert.deepEqual(rows.map((r) => `${r.provider}:${r.status}`), ['lazypay:overdue', 'snapmint:open', 'slice:paid']);
  assert.equal(rows[0].name, 'LazyPay');
});
test('credit analysis: per month, average a month, purchases, by app and top shops', () => {
  const ev = [
    ce('spend', 400, '2026-12-20', { merchant: 'Swiggy' }),
    ce('spend', 600, '2026-12-24', { merchant: 'Amazon', provider: 'slice' }),
    ce('spend', 300, '2027-01-04', { merchant: 'Swiggy' }),
    ce('spend', 200, '2027-01-10', { merchant: 'Swiggy', provider: 'snapmint' }),
    ce('bill', 1000, '2027-01-01', { dueDay: '2027-01-05' }),
    ce('repaid', 1000, '2027-01-03'),
  ];
  const a = creditInsights(ev, '2027-01-12');
  assert.deepEqual(a.months, [{ month: '2026-12', spent: 1000, purchases: 2 }, { month: '2027-01', spent: 500, purchases: 2 }]);
  assert.equal(a.totalSpent, 1500);
  assert.equal(a.purchases, 4);
  assert.equal(a.averagePerMonth, 750);
  assert.equal(a.averagePurchase, 375);
  assert.equal(a.repaid, 1000);
  assert.deepEqual(a.byProvider, [{ provider: 'lazypay', name: 'LazyPay', spent: 700, purchases: 2 }, { provider: 'slice', name: 'Slice', spent: 600, purchases: 1 }, { provider: 'snapmint', name: 'Snapmint', spent: 200, purchases: 1 }]);
  assert.deepEqual(a.topMerchants[0], { merchant: 'Swiggy', spent: 900, purchases: 3 });
  // A month with no credit use still counts towards the average once tracking has started.
  assert.equal(creditInsights([ce('spend', 900, '2026-12-21')], '2027-02-05').averagePerMonth, 300);
  assert.equal(creditInsights([], '2027-01-12').purchases, 0);
});

console.log(`\n${passed} checks passed`);
