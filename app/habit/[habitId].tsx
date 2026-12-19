// One habit's progress: opened from Habits (the chart button on a row) or the Home
// lineup's long-press menu ("See progress").
//   totals + streaks · day-wise bars (14 / 30 days) · week-wise bars (12 weeks)
//   which weekdays and times you do it · planned vs done · the last 10 sessions
// The numbers come from src/logic/habitStats.ts (pure functions, tested).
import { useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { GrowBar } from '../../src/components/motion';
import { BackHeader, Panel, Screen } from '../../src/components/screen';
import { Body, Display } from '../../src/components/ui';
import * as api from '../../src/data/api';
import { tapHaptic } from '../../src/lib/effects';
import { MONTH_SHORT, dayKey, formatDuration, formatMinutes, parseDay, prettyDay } from '../../src/lib/time';
import type { DayPlan, Habit, LogEntry } from '../../src/lib/types';
import { dailySeries, habitTotals, logValue, plannedDone, timeOfDay, weekdayCounts, weeklySeries } from '../../src/logic/habitStats';
import { bestStreak, currentStreak } from '../../src/logic/streaks';
import { useApp } from '../../src/state/AppData';
import { coaches, colors, onPastel, strong } from '../../src/theme';

const minuteOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const SOURCE: Record<LogEntry['source'], string> = { manual: 'Logged', timer: 'Timer', reminder: 'From a reminder', health: 'Health Connect' };

export default function HabitProgress() {
  const { habitId } = useLocalSearchParams<{ habitId: string }>();
  const { habitsById, logs, savedDays } = useApp();
  const habit = habitsById[habitId];
  const today = dayKey();
  const [span, setSpan] = useState<14 | 30>(14);
  const [plans, setPlans] = useState<DayPlan[]>([]);

  useFocusEffect(useCallback(() => {
    api.fetchRecentPlans(api.HISTORY_DAYS).then(setPlans).catch(() => {});
  }, []));

  const data = useMemo(() => {
    if (!habit) return null;
    return {
      totals: habitTotals(logs, habit, today),
      daily: dailySeries(logs, habit, today, span),
      weekly: weeklySeries(logs, habit, today, 12),
      weekdays: weekdayCounts(logs, habit.id),
      slots: timeOfDay(logs, habit.id, minuteOf),
      recent: logs.filter((l) => l.habitId === habit.id).sort((a, b) => b.loggedAt.localeCompare(a.loggedAt)).slice(0, 10),
    };
  }, [habit, logs, today, span]);

  if (!habit || !data) {
    return (
      <Screen>
        <BackHeader kicker="PROGRESS" title="Habit not found" />
        <Body color={colors.mute}>This habit may have been removed.</Body>
      </Screen>
    );
  }

  const { totals, daily, weekly, weekdays, slots, recent } = data;
  const fmt = valueFormatter(habit, totals.measure);
  const coach = coaches[habit.coach];
  const plannedStats = plannedDone(plans, logs, habit.id, today);
  const streak = currentStreak(logs, habit.id, today, savedDays);
  const best = bestStreak(logs, habit.id, savedDays);
  const thisWeek = weekly.at(-1)!;
  const lastWeek = weekly.at(-2)!;
  const maxDay = Math.max(...weekdays.map((d) => d.days), 1);
  const maxSlot = Math.max(...slots.map((x) => x.count), 1);
  const topSlot = [...slots].sort((a, b) => b.count - a.count)[0];
  const topDay = [...weekdays].sort((a, b) => b.days - a.days)[0];

  return (
    <Screen>
      <BackHeader kicker="PROGRESS" title={habit.name} />

      {/* Headline numbers */}
      <View style={[s.hero, { backgroundColor: coach.color }]}>
        <Body size={12} weight="heavy" color={onPastel.lilac}>
          {totals.measure === 'minutes' ? 'TIME PUT IN' : totals.measure === 'amount' ? `TOTAL ${habit.unit.toUpperCase()}` : 'TIMES DONE'}
        </Body>
        <Display size={40} style={{ lineHeight: 44 }}>{fmt(totals.total)}</Display>
        <Body size={13} weight="heavy" color={onPastel.lilac}>
          {totals.since ? `${totals.sessions} sessions on ${totals.activeDays} days since ${prettyDay(totals.since)}` : 'Nothing logged yet. Your first session shows up here.'}
        </Body>
      </View>
      <View style={s.row}>
        <Tile bg={colors.butter} ink={onPastel.butter} label="Streak" value={`${streak} d`} sub={`best ${best} days`} />
        <Tile bg={colors.mint} ink={onPastel.mint} label="Days a week" value={`${totals.daysPerWeek}`} sub={`target ${totals.target} · last 4 weeks`} />
      </View>
      <View style={s.row}>
        <Tile bg={colors.blue} ink={onPastel.blue} label="Per session" value={totals.sessions ? fmt(totals.perSession) : '—'} sub="on average" />
        <Tile bg={colors.peach} ink={onPastel.peach} label="This week" value={fmt(thisWeek.value)}
          sub={lastWeek.value ? `${thisWeek.value >= lastWeek.value ? 'up' : 'down'} from ${fmt(lastWeek.value)}` : `${thisWeek.days} days so far`} />
      </View>

      {/* Day-wise */}
      <Panel title="Day by day" right={span === 14 ? 'Show 30 days' : 'Show 14 days'} onRightPress={() => { tapHaptic(); setSpan(span === 14 ? 30 : 14); }}>
        <Bars items={daily.map((d, i) => ({ key: d.day, value: d.value, label: span === 14 || i % 5 === 0 ? String(parseDay(d.day).getDate()) : '', today: d.day === today }))}
          color={strong.lilac} format={fmt} />
        <Body size={12} weight="heavy" color={colors.mute}>
          {daily.filter((d) => d.value > 0).length} of {span} days · {fmt(daily.reduce((a, d) => a + d.value, 0))} in total
        </Body>
      </Panel>

      {/* Week-wise */}
      <Panel title="Week by week" right="12 weeks">
        <Bars items={weekly.map((w) => ({ key: w.week, value: w.value, label: `${parseDay(w.week).getDate()} ${MONTH_SHORT[parseDay(w.week).getMonth()].slice(0, 1)}`, today: w === thisWeek }))}
          color={strong.blue} format={fmt} />
        <Body size={12} weight="heavy" color={colors.mute}>Each bar is a week, Monday to Sunday.</Body>
      </Panel>

      {/* When */}
      <Panel title="When you do it">
        <View style={{ flexDirection: 'row', gap: 6 }}>
          {weekdays.map((d) => (
            <View key={d.label} style={{ flex: 1, alignItems: 'center', gap: 4 }}>
              <View style={[s.dot, { opacity: 0.25 + 0.75 * (d.days / maxDay), backgroundColor: d.days ? strong.mint : colors.soft }]}>
                <Body size={12} weight="heavy">{d.days}</Body>
              </View>
              <Body size={11} weight="heavy" color={colors.mute}>{d.label}</Body>
            </View>
          ))}
        </View>
        {slots.map((x) => (
          <View key={x.label} style={s.bar}>
            <Body size={13} weight="heavy" style={{ width: 80 }}>{x.label}</Body>
            <GrowBar value={x.count / maxSlot} color={strong.butter} track={colors.soft} height={12} style={{ flex: 1 }} />
            <Body size={13} weight="heavy" style={{ width: 28, textAlign: 'right' }}>{x.count}</Body>
          </View>
        ))}
        {totals.sessions ? (
          <Body size={12} weight="heavy" color={colors.mute}>Mostly on {topDay.label}s, in the {topSlot.label.toLowerCase()}.</Body>
        ) : null}
      </Panel>

      {/* Planned vs done */}
      <Panel title="Planned vs done" right={plannedStats.percent !== null ? `${plannedStats.percent}% kept` : undefined}>
        {plannedStats.planned ? (
          <>
            <GrowBar value={plannedStats.kept / plannedStats.planned} color={strong.mint} track={colors.soft} height={12} />
            <Body size={13} weight="heavy" color={colors.mute}>
              Planned on {plannedStats.planned} days: done on {plannedStats.kept}, skipped {plannedStats.skipped}.
            </Body>
          </>
        ) : <Body size={13} weight="heavy" color={colors.mute}>Once it’s been on a few saved plans, you’ll see how often you kept it.</Body>}
      </Panel>

      {/* Recent */}
      <Panel title="Recent sessions">
        {recent.length === 0 ? <Body size={13} weight="heavy" color={colors.mute}>No sessions yet.</Body> : null}
        {recent.map((l) => (
          <View key={l.id} style={s.session}>
            <View style={{ flex: 1 }}>
              <Body size={14} weight="heavy">{prettyDay(l.logDate)} · {formatMinutes(minuteOf(l.loggedAt))}</Body>
              <Body size={12} weight="heavy" color={colors.mute} numberOfLines={1}>
                {SOURCE[l.source]}{l.isMini ? ' · mini' : ''}{l.note ? ` · ${l.note}` : ''}
              </Body>
            </View>
            <Body size={14} weight="heavy">{l.durationSec ? formatDuration(l.durationSec) : fmt(logValue(l, habit, totals.measure))}</Body>
          </View>
        ))}
      </Panel>
    </Screen>
  );
}

/** "2h 15m" for minutes, "8,420 steps" for amounts, "12×" for taps. */
function valueFormatter(habit: Habit, measure: 'minutes' | 'amount' | 'count') {
  return (v: number) => {
    if (measure === 'minutes') {
      const m = Math.round(v);
      if (m < 60) return `${m}m`;
      return `${Math.floor(m / 60)}h${m % 60 ? ` ${m % 60}m` : ''}`;
    }
    if (measure === 'amount') return `${(Math.round(v * 10) / 10).toLocaleString('en-IN')}${habit.unit ? ` ${habit.unit}` : ''}`;
    return `${v}×`;
  };
}

function Tile({ bg, ink, label, value, sub }: { bg: string; ink: string; label: string; value: string; sub: string }) {
  return (
    <View style={[s.tile, { backgroundColor: bg }]}>
      <Body size={12} weight="heavy" color={ink}>{label}</Body>
      <Display size={24} style={{ lineHeight: 28 }}>{value}</Display>
      <Body size={11} weight="heavy" color={ink} numberOfLines={2}>{sub}</Body>
    </View>
  );
}

/** Simple vertical bars; tap one to see its value. */
function Bars({ items, color, format }: { items: { key: string; value: number; label: string; today?: boolean }[]; color: string; format: (v: number) => string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const max = Math.max(...items.map((i) => i.value), 1);
  const H = 96;
  const gap = items.length > 14 ? 2 : 4;
  const sel = items.find((i) => i.key === picked);
  return (
    <View>
      <Body size={12} weight="heavy" color={colors.primary} style={{ minHeight: 18 }}>
        {sel ? `${sel.label || prettyDay(sel.key)}: ${format(sel.value)}` : 'Tap a bar to see it'}
      </Body>
      <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap }}>
        {items.map((i) => (
          <Pressable key={i.key} onPress={() => setPicked(i.key === picked ? null : i.key)} style={{ flex: 1, height: H, justifyContent: 'flex-end' }}
            accessibilityRole="button" accessibilityLabel={`${prettyDay(i.key)}: ${format(i.value)}`}>
            <View style={{ height: Math.max(3, (i.value / max) * H), borderRadius: 4, backgroundColor: i.value ? color : colors.soft,
              borderWidth: i.today || i.key === picked ? 2 : 0, borderColor: colors.ink }} />
          </Pressable>
        ))}
      </View>
      <View style={{ flexDirection: 'row', gap, marginTop: 3 }}>
        {items.map((i) => <Body key={i.key} size={9} weight="heavy" color={colors.mute} style={{ flex: 1, textAlign: 'center' }} numberOfLines={1}>{i.label}</Body>)}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  hero: { borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, gap: 2 },
  row: { flexDirection: 'row', gap: 10 },
  tile: { flex: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center' },
  session: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 6 },
});
