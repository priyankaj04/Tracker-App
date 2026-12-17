// Stats tab, "The Ratings" (mockup 6): Week / Month / Season switch, how often you
// showed up (vs the period before), this month's calendar, hours per habit,
// your best time slot and the habit you skip most.
// The numbers come from pure functions in src/logic/stats.ts.
import { GrowBar } from '../../src/components/motion';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Display, StickerSlot } from '../../src/components/ui';
import * as api from '../../src/data/api';
import { dayKey, parseDay } from '../../src/lib/time';
import type { CoachId, DayPlan } from '../../src/lib/types';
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
  const { logs, habitsById, todayPlan } = useApp();
  const today = dayKey();
  const { sticker, uri } = useStickerOfDay(today);
  const [range, setRange] = useState<Range>('month');
  const [plans, setPlans] = useState<DayPlan[]>([]);

  // Load saved plans each time the tab opens (reads only; nothing is written here).
  useFocusEffect(useCallback(() => {
    api.fetchRecentPlans(api.HISTORY_DAYS).then(setPlans).catch(() => {});
  }, []));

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
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {([['Goals', 'Where this is going', '/goals', colors.peach], ['Progress', 'Look how far you came', '/progress', colors.lilac], ['Season', 'The season so far', '/recap?kind=season', colors.butter]] as const).map(([t, sub, href, bg]) => (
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
});
