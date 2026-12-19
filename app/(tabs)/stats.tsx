// Stats tab, "The Ratings": everything on one page, for the stretch picked at the top
// (Week / Month / Season):
//   showed up % · calendar · hours per habit · best slot / most skipped   (mockup 6)
//   goals · health (steps, workouts, sleep, weight) · money               (one-page Stats, Dec 2026)
// The numbers come from pure functions in src/logic/stats.ts and src/logic/overview.ts.
import { GrowBar } from '../../src/components/motion';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Display, StickerSlot } from '../../src/components/ui';
import * as api from '../../src/data/api';
import { dayKey, parseDay } from '../../src/lib/time';
import type { CoachId, DayPlan } from '../../src/lib/types';
import { guessHealthMap } from '../../src/logic/auto';
import { formatRupees, shortLabel } from '../../src/logic/money';
import { goalSummary, habitSessions, moneyInPeriod, sleepAverage, stepsByDay, stepsStats, weightChange } from '../../src/logic/overview';
import { readStepsDaily } from '../../src/data/auto';
import { useAuto } from '../../src/state/Auto';
import { useExtras } from '../../src/state/Extras';
import { useMoney } from '../../src/state/Money';
import { seasonInfo, totalCups } from '../../src/logic/rewards';
import { bestSlot, hoursByHabit, monthCells, mostSkipped, periods, showedUp, type Range } from '../../src/logic/stats';
import { tapHaptic } from '../../src/lib/effects';
import { useApp } from '../../src/state/AppData';
import { useStickerOfDay } from '../../src/state/useStickerOfDay';
import { colors, onPastel, strong } from '../../src/theme';
import { TabSpacer } from '../../src/components/screen';

const MONTH_NAME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHADES = ['#F3EEE6', '#E6DDF8', '#B9A5EC', '#6E52C4'];
const EMPTY_CELL = '#FBF7F0';
// Stronger versions of each coach's pastel, for bars (mockup 6).
const STRONG: Record<CoachId, string> = { chandler: strong.blue, joey: strong.butter, ross: strong.blush, phoebe: strong.mint, rachel: strong.peach, monica: strong.lilac };
const RANGES: { id: Range; label: string }[] = [{ id: 'week', label: 'Week' }, { id: 'month', label: 'Month' }, { id: 'season', label: 'Season' }];

export default function Stats() {
  const { logs, habits, habitsById, todayPlan } = useApp();
  const { goals } = useExtras();
  const { txns, budgets } = useMoney();
  const { settings: autoSettings, available: autoAvailable } = useAuto();
  const healthOn = !!(autoSettings.health?.on && autoAvailable.health);
  const [hcSteps, setHcSteps] = useState<{ day: string; steps: number }[]>([]);
  const today = dayKey();
  const { sticker, uri } = useStickerOfDay(today);
  const [range, setRange] = useState<Range>('month');
  const [plans, setPlans] = useState<DayPlan[]>([]);

  // Load saved plans each time the tab opens (reads only; nothing is written here).
  useFocusEffect(useCallback(() => {
    api.fetchRecentPlans(api.HISTORY_DAYS).then(setPlans).catch(() => {});
    // Daily steps straight from Health Connect (last 30 days), read each time Stats opens.
    if (healthOn) readStepsDaily(30).then((d) => { if (d.length) setHcSteps(d); }).catch(() => {});
  }, [healthOn]));

  // Today's plan from memory is newer than what the server may have yet.
  const allPlans = useMemo(
    () => (todayPlan ? [...plans.filter((p) => p.planDate !== today), todayPlan] : plans),
    [plans, todayPlan, today],
  );

  const season = seasonInfo(totalCups(logs)).season;
  const { now, before } = useMemo(() => periods(range, today, logs), [range, today, logs]);
  const pct = showedUp(allPlans, logs, now);
  const prev = showedUp(allPlans, logs, before);
  const cells = useMemo(() => monthCells(allPlans, logs, today), [allPlans, logs, today]);
  const hours = useMemo(() => hoursByHabit(logs, habitsById, now), [logs, habitsById, now]);
  const slot = bestSlot(allPlans, logs, now);
  const skipped = mostSkipped(allPlans, logs, now, today);
  const maxHours = Math.max(0.1, ...hours.map((h) => h.hours));

  const beforeName = range === 'month' ? `in ${MONTH_NAME[parseDay(before.from).getMonth()]}` : range === 'week' ? 'last week' : 'last season';
  const compare = pct === null ? 'Nothing planned yet in this stretch'
    : prev === null ? 'of planned habits'
    : `of planned habits · ${pct >= prev ? 'up' : 'down'} from ${prev}% ${beforeName}`;
  const rangeWord = range === 'week' ? 'this week' : range === 'month' ? 'this month' : 'this season';
  const fmtH = (h: number) => `${Number.isInteger(h) ? h : h.toFixed(1)}h`;

  // Which habits the health data belongs to (picked in Automatic logging, else guessed by name).
  const hmap = useMemo(() => {
    const g = guessHealthMap(habits);
    const h: Partial<Record<'exercise' | 'steps' | 'sleep' | 'weight', string | null>> = autoSettings.health ?? {};
    const pick = (k: 'exercise' | 'steps' | 'sleep' | 'weight') => (h[k] === undefined ? g[k] : h[k] ?? undefined);
    return { exercise: pick('exercise'), steps: pick('steps'), sleep: pick('sleep'), weight: pick('weight') };
  }, [habits, autoSettings.health]);
  const goalLines = useMemo(() => goals.map((g) => goalSummary(g, logs, today)), [goals, logs, today]);
  const money = useMemo(() => moneyInPeriod(txns, now), [txns, now]);
  const stepsHabit = hmap.steps ? habitsById[hmap.steps] : undefined;
  const stepDays = useMemo(() => stepsByDay(logs, hmap.steps, hcSteps, now), [logs, hmap.steps, hcSteps, now]);
  const stepGoal = stepsHabit?.goalAmount && stepsHabit.goalAmount > 0 ? stepsHabit.goalAmount : 8000;
  const steps = stepsStats(stepDays, stepGoal);
  const gym = hmap.exercise ? habitsById[hmap.exercise] : undefined;
  const workouts = gym ? habitSessions(logs, gym, now) : null;
  const sleepH = hmap.sleep && habitsById[hmap.sleep] ? sleepAverage(logs, habitsById[hmap.sleep], now) : null;
  const weight = hmap.weight ? weightChange(logs, hmap.weight, now) : null;
  const budgetTotal = budgets.reduce((sum, b) => sum + b.amount, 0);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View>
          <Body size={12} weight="heavy" color={colors.primary}>THE RATINGS</Body>
          <Display size={30} style={{ lineHeight: 32, marginTop: 2, marginBottom: 10 }}>Season {season} so far</Display>
          <View style={s.seg} accessibilityRole="tablist" accessibilityLabel="Time range">
            {RANGES.map((r) => {
              const on = r.id === range;
              return (
                <Pressable key={r.id} onPress={() => setRange(r.id)} accessibilityRole="tab" accessibilityState={{ selected: on }}
                  style={[s.segBtn, on && { backgroundColor: colors.ink }]} onPressIn={on ? undefined : tapHaptic}>
                  <Body size={14} weight="heavy" color={on ? '#fff' : colors.mute}>{r.label}</Body>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={s.hero}>
          <View style={{ flex: 1 }}>
            <Body size={12} weight="heavy" color={onPastel.blue}>SHOWED UP ON</Body>
            <Display size={44} style={{ lineHeight: 46 }}>{pct === null ? '—' : `${pct}%`}</Display>
            <Body size={13} weight="heavy" color={onPastel.blue} style={{ lineHeight: 18 }}>{compare}</Body>
          </View>
          <StickerSlot label="Celebration sticker" size={96} tint={colors.bg} tilt={-5} uri={uri} cacheKey={sticker?.id} />
        </View>

        <View style={s.card}>
          <View style={[s.head, { marginBottom: 8 }]}>
            <Display size={18}>{MONTH_NAME[parseDay(today).getMonth()]}</Display>
            <Body size={12} weight="heavy" color={colors.mute}>outlined = today</Body>
          </View>
          <View style={s.cal}>
            {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
              <View key={`h${i}`} style={s.cellWrap}><Body size={10} weight="heavy" color={colors.mute} style={{ textAlign: 'center' }}>{d}</Body></View>
            ))}
          </View>
          <View style={s.cal} accessibilityLabel="Calendar of days done this month">
            {cells.map((c, i) => (
              <View key={i} style={s.cellWrap}>
                <View style={[s.cell, { backgroundColor: c.level < 0 ? EMPTY_CELL : SHADES[c.level] }, c.day === today && s.today]} />
              </View>
            ))}
          </View>
          <View style={s.legend}>
            <Body size={11} weight="heavy" color={colors.mute}>less</Body>
            {SHADES.map((c) => <View key={c} style={[s.legendBox, { backgroundColor: c }]} />)}
            <Body size={11} weight="heavy" color={colors.mute}>more</Body>
          </View>
        </View>

        <View style={[s.card, { gap: 7 }]}>
          <Display size={18} style={{ marginBottom: 2 }}>Hours by habit {rangeWord}</Display>
          {hours.length === 0 ? <Body size={13} weight="heavy" color={colors.mute}>Use the timer when you log, and your hours show up here.</Body> : null}
          {hours.filter((h) => habitsById[h.habitId]).slice(0, 6).map((h) => {
            const habit = habitsById[h.habitId];
            return (
              <View key={h.habitId} style={s.bar}>
                <Body size={13} weight="heavy" style={{ width: 76 }} numberOfLines={1}>{habit.name}</Body>
                <GrowBar value={h.hours / maxHours} color={STRONG[habit.coach]} track={colors.soft} height={14} style={{ flex: 1 }} />
                <Body size={13} weight="heavy" style={{ width: 44, textAlign: 'right' }}>{fmtH(h.hours)}</Body>
              </View>
            );
          })}
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={[s.tile, { backgroundColor: colors.mint }]}>
            <Body size={12} weight="heavy" color={onPastel.mint}>Your best slot</Body>
            <Display size={20} style={{ lineHeight: 23 }}>{slot?.label ?? 'Not yet'}</Display>
            <Body size={12} weight="heavy" color={onPastel.mint}>{slot ? `${slot.percent}% done on time` : 'Needs a few more planned days'}</Body>
          </View>
          <View style={[s.tile, { backgroundColor: colors.peach }]}>
            <Body size={12} weight="heavy" color={onPastel.peach}>Most skipped</Body>
            <Display size={20} style={{ lineHeight: 23 }} >{skipped ? habitsById[skipped.habitId]?.name ?? '—' : 'Nothing!'}</Display>
            <Body size={12} weight="heavy" color={onPastel.peach}>{skipped ? `usually on ${skipped.weekday}` : 'You showed up for all of it'}</Body>
          </View>
        </View>
        {/* ---------------- Goals ---------------- */}
        <View style={[s.card, { gap: 10 }]}>
          <View style={s.head}>
            <Display size={18}>Goals</Display>
            <Pressable onPress={() => router.push('/goals')} accessibilityRole="link" hitSlop={10}>
              <Body size={13} weight="heavy" color={colors.primary}>{goalLines.length ? 'Open goals' : '+ Add a goal'}</Body>
            </Pressable>
          </View>
          {goalLines.length === 0 ? <Body size={13} weight="heavy" color={colors.mute}>A weight target, a number of songs or a list of topics: progress and predictions show here.</Body> : null}
          {goalLines.map((g) => (
            <Pressable key={g.id} onPress={() => router.push('/goals')} accessibilityRole="button" accessibilityLabel={`${g.title}: ${g.right}. ${g.line}`} style={{ gap: 4 }}>
              <View style={s.head}>
                <Body size={14} weight="heavy" numberOfLines={1} style={{ flex: 1 }}>{g.title}</Body>
                <Body size={13} weight="heavy" color={colors.mute}>{g.right}</Body>
              </View>
              {g.fraction !== null ? <GrowBar value={g.fraction} color={strong.peach} track={colors.soft} height={10} /> : null}
              <Body size={12} weight="heavy" color={colors.mute}>{g.line}</Body>
            </Pressable>
          ))}
        </View>

        {/* ---------------- Health ---------------- */}
        <View style={[s.card, { gap: 10 }]}>
          <View style={s.head}>
            <Display size={18}>Health {rangeWord}</Display>
            {!healthOn && autoAvailable.health ? (
              <Pressable onPress={() => router.push('/auto')} accessibilityRole="link" hitSlop={10}>
                <Body size={13} weight="heavy" color={colors.primary}>Connect</Body>
              </Pressable>
            ) : null}
          </View>
          <StepsChart days={stepDays} goal={stepGoal} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <MiniStat bg={colors.blush} ink={onPastel.blush} label="Steps a day" value={steps.avg.toLocaleString('en-IN')} sub={`${steps.daysHit} days hit ${stepGoal.toLocaleString('en-IN')}`} />
            <MiniStat bg={colors.mint} ink={onPastel.mint} label={gym ? gym.name : 'Workouts'} value={workouts ? `${workouts.sessions}×` : '—'} sub={workouts ? `${fmtH(Math.round(workouts.minutes / 6) / 10)} in total` : 'Pick a workout habit'} />
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <MiniStat bg={colors.lilac} ink={onPastel.lilac} label="Sleep" value={sleepH !== null ? `${sleepH} h` : '—'} sub={sleepH !== null ? 'a night, on average' : 'No sleep logged'} />
            <MiniStat bg={colors.peach} ink={onPastel.peach} label="Weight" value={weight ? `${weight.change > 0 ? '+' : weight.change < 0 ? '−' : ''}${Math.abs(weight.change)} kg` : '—'}
              sub={weight ? `${weight.from} → ${weight.to} kg` : 'Weigh in twice to compare'} />
          </View>
          {steps.best && steps.best.steps > 0 ? (
            <Body size={12} weight="heavy" color={colors.mute}>Best day: {steps.best.steps.toLocaleString('en-IN')} steps on {parseDay(steps.best.day).getDate()} {MONTH_NAME[parseDay(steps.best.day).getMonth()].slice(0, 3)}</Body>
          ) : null}
        </View>

        {/* ---------------- Money ---------------- */}
        <View style={[s.card, { gap: 10 }]}>
          <View style={s.head}>
            <Display size={18}>Money {rangeWord}</Display>
            <Pressable onPress={() => router.navigate('/money')} accessibilityRole="link" hitSlop={10}>
              <Body size={13} weight="heavy" color={colors.primary}>Open Money</Body>
            </Pressable>
          </View>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <MiniStat bg={colors.peach} ink={onPastel.peach} label="Spent" value={formatRupees(Math.round(money.spent))}
              sub={range === 'month' && budgetTotal > 0 ? `of ${formatRupees(budgetTotal)} budget` : `${money.byCategory.length} categories`} />
            <MiniStat bg={colors.mint} ink={onPastel.mint} label="Came in" value={formatRupees(Math.round(money.income))}
              sub={money.income > money.spent ? `${formatRupees(Math.round(money.income - money.spent))} saved` : 'income logged'} />
          </View>
          {range === 'month' && budgetTotal > 0 ? <GrowBar value={money.spent / budgetTotal} color={money.spent > budgetTotal ? colors.accent : strong.mint} track={colors.soft} height={10} /> : null}
          {money.byCategory.slice(0, 5).map((c) => (
            <View key={c.category} style={s.bar}>
              <Body size={13} weight="heavy" style={{ width: 76 }} numberOfLines={1}>{shortLabel(c.category)}</Body>
              <GrowBar value={c.amount / Math.max(1, money.byCategory[0].amount)} color={strong.butter} track={colors.soft} height={14} style={{ flex: 1 }} />
              <Body size={13} weight="heavy" style={{ width: 70, textAlign: 'right' }}>{formatRupees(Math.round(c.amount))}</Body>
            </View>
          ))}
          {money.byCategory.length === 0 ? <Body size={13} weight="heavy" color={colors.mute}>No spending logged {rangeWord}.</Body> : null}
          {range === 'season' ? <Body size={11} weight="heavy" color={colors.mute}>Money shows this month and last month.</Body> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          {([['Progress', 'Look how far you came', '/progress', colors.lilac], ['Season recap', 'The season so far', '/recap?kind=season', colors.butter]] as const).map(([t, sub, href, bg]) => (
            <Pressable key={t} onPress={() => router.push(href)} accessibilityRole="button" accessibilityLabel={`${t}: ${sub}`}
              style={{ flex: 1, minHeight: 72, borderRadius: 18, backgroundColor: bg, padding: 12, justifyContent: 'space-between' }}>
              <Display size={17}>{t}</Display>
              <Body size={11} weight="heavy" color={onPastel.lilac}>{sub}</Body>
            </Pressable>
          ))}
        </View>
        <TabSpacer />
      </ScrollView>
    </SafeAreaView>
  );
}

/** A small pastel number tile used in the Health and Money sections. */
function MiniStat({ bg, ink, label, value, sub }: { bg: string; ink: string; label: string; value: string; sub: string }) {
  return (
    <View style={[s.tile, { backgroundColor: bg }]}>
      <Body size={12} weight="heavy" color={ink} numberOfLines={1}>{label}</Body>
      <Display size={22} style={{ lineHeight: 26 }}>{value}</Display>
      <Body size={11} weight="heavy" color={ink} numberOfLines={2}>{sub}</Body>
    </View>
  );
}

/**
 * Steps per day as bars, with the goal as a dashed line. Over a month, each bar is a
 * week's average instead, so the bars stay readable.
 */
function StepsChart({ days, goal }: { days: { day: string; steps: number }[]; goal: number }) {
  const bars: { key: string; steps: number; label: string }[] = [];
  if (days.length <= 31) {
    days.forEach((d, i) => bars.push({ key: d.day, steps: d.steps, label: days.length <= 7 || i % 5 === 0 ? String(parseDay(d.day).getDate()) : '' }));
  } else {
    for (let i = 0; i < days.length; i += 7) {
      const week = days.slice(i, i + 7);
      bars.push({ key: week[0].day, steps: Math.round(week.reduce((a, d) => a + d.steps, 0) / week.length), label: `${parseDay(week[0].day).getDate()}/${parseDay(week[0].day).getMonth() + 1}` });
    }
  }
  const max = Math.max(goal, ...bars.map((b) => b.steps));
  const H = 84;
  return (
    <View accessible accessibilityLabel={`Steps chart, goal ${goal}`}>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: bars.length > 14 ? 2 : 5 }}>
        <View style={[s.goalLine, { bottom: (goal / max) * H }]} />
        {bars.map((b) => (
          <View key={b.key} style={{ flex: 1, height: Math.max(3, (b.steps / max) * H), borderRadius: 4, backgroundColor: b.steps >= goal ? strong.mint : strong.blush }} />
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap: bars.length > 14 ? 2 : 5, marginTop: 3 }}>
        {bars.map((b) => <Body key={b.key} size={9} weight="heavy" color={colors.mute} style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{b.label}</Body>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  seg: { flexDirection: 'row', backgroundColor: colors.soft, borderRadius: 14, padding: 4, gap: 4 },
  segBtn: { flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  hero: { backgroundColor: colors.blue, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  card: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cal: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -2 },
  cellWrap: { width: `${100 / 7}%`, padding: 2 },
  cell: { height: 18, borderRadius: 5 },
  today: { borderWidth: 2, borderColor: colors.accent },
  legend: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4, marginTop: 8 },
  legendBox: { width: 12, height: 12, borderRadius: 3 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flex: 1, height: 14, borderRadius: 7, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 14, borderRadius: 7 },
  tile: { flex: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  goalLine: { position: 'absolute', left: 0, right: 0, borderTopWidth: 1.5, borderStyle: 'dashed', borderColor: colors.mute },
});
