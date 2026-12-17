// "Your weekly script" (mockup 3): the whole week's plan, plus Monica's suggestions
// worked out from your last two weeks of logs (src/logic/adapt.ts).
// Nothing changes until you approve. Opened from the Plan tab ("This week").
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet, useFeedback } from '../src/components/feedback';
import { BackHeader, CheckIcon, Screen } from '../src/components/screen';
import { Body, Button } from '../src/components/ui';
import * as api from '../src/data/api';
import { eventSpans } from '../src/data/extras';
import { WEEKDAY_SHORT, addDays, dayKey, daysBetween, formatMinutes, nowMinutes, parseDay } from '../src/lib/time';
import type { DayPlan, Habit, PlanItem } from '../src/lib/types';
import { type Change, applyChange, monicaSummary, suggestChanges } from '../src/logic/adapt';
import { mondayOf } from '../src/logic/insights';
import { buildDayPlan } from '../src/logic/planner';
import { seasonStart } from '../src/logic/stats';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { coaches, colors } from '../src/theme';

const minuteOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };

export default function Week() {
  const { habits, habitsById, profile, blocks, logs, todayItems, todayPlan, setHabits, replanToday } = useApp();
  const { events, modes } = useExtras();
  const { toast, confirm } = useFeedback();
  const today = dayKey();
  const monday = mondayOf(today);
  const [day, setDay] = useState(today);
  const [saved, setSaved] = useState<DayPlan[]>([]);
  const [review, setReview] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  // Past days of this week show the plan you actually had (saved versions).
  useFocusEffect(useCallback(() => {
    let alive = true;
    api.fetchRecentPlans(8).then((p) => { if (alive) setSaved(p); }).catch(() => {});
    return () => { alive = false; };
  }, []));

  const changes = suggestChanges(habits, logs, today, minuteOf);
  const week = Math.floor(daysBetween(seasonStart(logs, today), today) / 7) + 1;

  const items: PlanItem[] = (() => {
    if (day === today) return todayItems;
    if (day < today) return saved.filter((p) => p.planDate === day).at(-1)?.items ?? [];
    if (!profile) return [];
    const mode = modes.filter((m) => m.fromDay <= day && m.toDay >= day).at(-1)?.kind ?? null;
    return buildDayPlan(habits, profile, blocks, day, { events: eventSpans(events, day), mode }).items;
  })();

  const doneIds = new Set(logs.filter((l) => l.logDate === day).map((l) => l.habitId));
  const now = nowMinutes();
  const nowIndex = day === today ? items.findIndex((i) => i.start >= now) : -1;

  async function approve(list: Change[]) {
    if (!list.length) return;
    let next: Habit[] = habits;
    for (const c of list) next = next.map((h) => (h.id === c.habitId ? applyChange(h, c) : h));
    const changed = next.filter((h, i) => h !== habits[i]);
    try {
      for (const h of changed) await api.saveHabit(h);
    } catch {
      toast('Couldn’t save. Check your internet and try again.');
      return;
    }
    setHabits(next);
    setReview(false);
    if (todayPlan?.source === 'user') {
      const ok = await confirm({ title: 'Refresh today’s plan too?', message: 'You moved things today by hand. Your moves stay in History either way.', confirmLabel: 'Refresh today', cancelLabel: 'Keep today' });
      if (!ok) { toast('Saved · applies from tomorrow'); return; }
    }
    await replanToday(next);
    toast(`${list.length === 1 ? '1 change' : `${list.length} changes`} approved · plan refreshed`);
  }

  return (
    <Screen>
      <BackHeader kicker={`WEEK ${week} · WRITTEN FROM YOUR LOGS`} title="Your weekly script" />

      {!dismissed ? (
        <View style={s.monica}>
          <View style={{ flexDirection: 'row', gap: 10, alignItems: 'flex-start' }}>
            <View style={s.avatar}><Body size={15} weight="heavy">M</Body></View>
            <Body size={14} weight="bold" style={{ flex: 1, lineHeight: 19 }}>
              <Body size={14} weight="heavy">{changes.length ? `Monica rewrote ${changes.length === 1 ? '1 thing' : `${changes.length} things`}. ` : 'Monica checked your week. '}</Body>
              {monicaSummary(changes)}
            </Body>
          </View>
          {changes.length ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Pressable onPress={() => setReview(true)} accessibilityRole="button" style={[s.twoBtn, s.outline]}><Body size={14} weight="heavy">Review changes</Body></Pressable>
              <Pressable onPress={() => approve(changes)} accessibilityRole="button" style={[s.twoBtn, { backgroundColor: colors.ink }]}><Body size={14} weight="heavy" color="#fff">Approve all</Body></Pressable>
            </View>
          ) : (
            <Pressable onPress={() => setDismissed(true)} accessibilityRole="button" style={[s.twoBtn, s.outline]}><Body size={14} weight="heavy">Got it</Body></Pressable>
          )}
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 6 }}>
        {[0, 1, 2, 3, 4, 5, 6].map((i) => {
          const d = addDays(monday, i);
          const on = d === day;
          return (
            <Pressable key={d} onPress={() => setDay(d)} accessibilityRole="button" accessibilityState={{ selected: on }}
              accessibilityLabel={`${WEEKDAY_SHORT[parseDay(d).getDay()]} ${parseDay(d).getDate()}`} style={[s.dayBtn, { backgroundColor: on ? colors.ink : colors.soft }]}>
              <Body size={12} weight="heavy" color={on ? '#fff' : colors.ink}>{WEEKDAY_SHORT[parseDay(d).getDay()]}</Body>
              <Body size={16} weight="heavy" color={on ? '#fff' : colors.ink}>{parseDay(d).getDate()}</Body>
            </Pressable>
          );
        })}
      </View>

      <View style={{ gap: 6 }}>
        {items.length === 0 ? (
          <Body size={14} weight="bold" color={colors.mute}>{day < today ? 'No plan was saved for this day.' : 'Nothing planned. A rest day, or a mode is on.'}</Body>
        ) : null}
        {items.map((item, i) => {
          const h = habitsById[item.habitId];
          if (!h) return null;
          const done = doneIds.has(h.id);
          const past = day < today || (day === today && item.start + item.duration <= now);
          return (
            <View key={`${item.habitId}-${item.start}`}>
              {i === nowIndex ? <NowLine /> : null}
              <View style={s.row}>
                <Body size={12} weight="heavy" color={colors.mute} style={s.time}>{formatMinutes(item.start)}</Body>
                <View style={[s.slot, { backgroundColor: coaches[h.coach].color, opacity: done || past ? 0.6 : 1 }]}
                  accessible accessibilityLabel={`${h.name}, ${item.duration} minutes with ${coaches[h.coach].name}${done ? ', done' : ''}`}>
                  <Body size={14} weight="heavy" style={[{ flex: 1 }, done && { textDecorationLine: 'line-through' }]}>{h.name}{item.mini ? ' · MINI' : ''}</Body>
                  <Body size={12} weight="heavy">{h.logType === 'tap' && h.unit !== 'min' ? '' : `${item.duration} min · `}{coaches[h.coach].name}</Body>
                </View>
              </View>
            </View>
          );
        })}
        {nowIndex === -1 && day === today && items.length > 0 ? <NowLine /> : null}
      </View>

      <ReviewSheet open={review} changes={changes} habitsById={habitsById} onClose={() => setReview(false)} onApprove={approve} />
    </Screen>
  );
}

function NowLine() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, marginVertical: 4 }}>
      <Body size={12} weight="heavy" color={colors.accent} style={{ width: 64, textAlign: 'right' }}>NOW</Body>
      <View style={{ flex: 1, height: 2, backgroundColor: colors.accent }} />
    </View>
  );
}

function ReviewInner({ changes, habitsById, onClose, onApprove }: {
  changes: Change[]; habitsById: Record<string, Habit>; onClose: () => void; onApprove: (c: Change[]) => Promise<void>;
}) {
  const [picked, setPicked] = useState(() => changes.map(() => true));
  const chosen = changes.filter((_, i) => picked[i]);
  return (
    <Sheet visible onClose={onClose} kicker="MONICA’S NOTES" title="Review changes"
      footer={<Button title={chosen.length ? `Approve ${chosen.length === 1 ? '1 change' : `${chosen.length} changes`}` : 'Pick at least one'} kind="accent" disabled={!chosen.length} onPress={() => onApprove(chosen)} />}>
      {changes.map((c, i) => {
        const h = habitsById[c.habitId];
        const before = c.kind === 'time' ? (c.from ? formatMinutes(Number(c.from.slice(0, 2)) * 60 + Number(c.from.slice(3, 5))) : 'any time')
          : c.kind === 'duration' ? `${c.from} min` : `${c.from} days a week`;
        return (
          <Pressable key={`${c.habitId}-${c.kind}`} onPress={() => setPicked((p) => p.map((v, j) => (j === i ? !v : v)))}
            accessibilityRole="checkbox" accessibilityState={{ checked: picked[i] }} style={[s.change, { backgroundColor: h ? coaches[h.coach].color : colors.soft }]}>
            <View style={[s.box, picked[i] && { backgroundColor: colors.ink }]}>{picked[i] ? <CheckIcon size={14} /> : null}</View>
            <View style={{ flex: 1 }}>
              <Body size={14} weight="heavy">{c.text}</Body>
              <Body size={12} weight="heavy" color="#4A3F63">Was {before}</Body>
            </View>
          </Pressable>
        );
      })}
    </Sheet>
  );
}
function ReviewSheet(props: { open: boolean } & Parameters<typeof ReviewInner>[0]) {
  return props.open ? <ReviewInner {...props} /> : null;
}

const s = StyleSheet.create({
  monica: { backgroundColor: colors.lilac, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, gap: 10 },
  avatar: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  twoBtn: { flex: 1, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  outline: { borderWidth: 2, borderColor: colors.ink },
  dayBtn: { flex: 1, height: 58, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  time: { width: 64, textAlign: 'right' },
  slot: { flex: 1, height: 44, borderRadius: 14, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12 },
  change: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 16, padding: 12, minHeight: 56 },
  box: { width: 26, height: 26, borderRadius: 8, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
