// Day plan: your day fitted around fixed times. Tap a habit, nudge it ±15 min, Save.
// Each Save adds a NEW version in Supabase (day_plans), so history is never lost.
import { useEffect, useMemo, useState } from 'react';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useFeedback } from '../../src/components/feedback';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Display } from '../../src/components/ui';
import { tapHaptic } from '../../src/lib/effects';
import { dayKey, formatMinutes, nowMinutes, prettyDay, toMinutes } from '../../src/lib/time';
import type { PlanItem } from '../../src/lib/types';
import { shortTime } from '../../src/logic/history';
import { buildDayPlan, busySpans, findClash, wakeFor } from '../../src/logic/planner';
import { useApp } from '../../src/state/AppData';
import { coaches, colors, onPastel } from '../../src/theme';
import { TabSpacer, useTabBar } from '../../src/components/screen';

export default function Plan() {
  const { profile, habits, habitsById, blocks, todayPlan, todayItems, saveTodayPlan, dayExtras, logs } = useApp();
  const today = dayKey();
  const { toast, confirm } = useFeedback();
  const { floatBottom } = useTabBar(); // the move panel floats just above the tab bar, whatever the phone

  // `draft` is the plan as you edit it; it only reaches Supabase when you press Save.
  const [draft, setDraft] = useState<PlanItem[]>(todayPlan?.items ?? []);
  const [selected, setSelected] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);

  // When a newer saved plan arrives (e.g. from a refresh) and you aren't editing, show it.
  useEffect(() => {
    if (!dirty) setDraft(todayPlan?.items ?? []);
  }, [todayPlan, dirty]);

  const busy = useMemo(() => (profile ? busySpans(profile, blocks, today, dayExtras?.events) : []), [profile, blocks, today, dayExtras]);
  const names = useMemo(() => Object.fromEntries(habits.map((h) => [h.id, h.name])), [habits]);
  const fixedToday = busy.filter((b) => b.label !== 'Asleep');

  const rows = useMemo(() => {
    const habitRows = draft.filter((i) => habitsById[i.habitId]).map((i) => ({ kind: 'habit' as const, start: i.start, item: i }));
    const blockRows = fixedToday.map((b) => ({ kind: 'block' as const, start: b.start, block: b }));
    return [...habitRows, ...blockRows].sort((a, b) => a.start - b.start);
  }, [draft, habitsById, fixedToday]);

  const sel = draft.find((i) => i.habitId === selected) ?? null;
  const doneToday = new Set(logs.filter((l) => l.logDate === today).map((l) => l.habitId));
  const miniToday = new Set(todayItems.filter((i) => i.mini).map((i) => i.habitId));
  const now = nowMinutes();
  // Where the orange NOW line goes: before the first row that starts after now.
  const nowAt = rows.findIndex((r) => r.start > now);
  const clash = sel ? findClash(sel, draft, busy, names) : null;

  function move(delta: number) {
    if (!sel || !profile) return;
    tapHaptic();
    const min = toMinutes(wakeFor(profile, today));
    const max = toMinutes(profile.sleepTime) - sel.duration;
    setDraft((items) =>
      items
        .map((i) => (i.habitId === sel.habitId ? { ...i, start: Math.max(min, Math.min(max, i.start + delta)) } : i))
        .sort((a, b) => a.start - b.start),
    );
    setDirty(true);
  }

  async function save() {
    await saveTodayPlan(draft, 'user');
    setDirty(false);
    setSelected(null);
  }

  async function rebuild() {
    if (!profile) return;
    const { items } = buildDayPlan(habits, profile, blocks, today, dayExtras ?? {});
    setDraft(items);
    await saveTodayPlan(items, 'auto');
    setDirty(false);
  }

  const savedAt = todayPlan ? new Date(todayPlan.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : null;
  const pill = (hhmm: string) => formatMinutes(toMinutes(hhmm)).replace(/ (AM|PM)$/, '');
  const college = fixedToday.filter((b) => b.label !== 'Asleep');
  const dayName = prettyDay(today).replace(',', '').toUpperCase();

  async function saveWithToast() {
    await save();
    toast('Saved as a new version · kept in your history');
  }

  async function rebuildAsk() {
    const ok = await confirm({
      title: 'Rebuild today’s plan?',
      message: dirty || todayPlan?.source === 'user' ? 'Your moves today will be replaced by a fresh plan. The old version stays in History.' : 'Fits every habit into today’s free time again.',
      confirmLabel: 'Rebuild',
    });
    if (!ok) return;
    await rebuild();
    toast('Plan rebuilt');
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
          <View style={{ flex: 1 }}>
            <Body size={12} weight="heavy" color={colors.primary}>{dayName} · FITTED TO YOUR TIMINGS</Body>
            <Display size={30} style={{ lineHeight: 32, marginTop: 2 }}>How your day fits</Display>
          </View>
          <Pressable onPress={() => router.navigate('/history')} accessibilityRole="button" accessibilityLabel="History" style={s.historyBtn}>
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
              <Path d="M3 12a9 9 0 1 0 3-6.7L3 8" /><Path d="M3 3v5h5M12 7v5l3 2" />
            </Svg>
            <Body size={13} weight="heavy">History</Body>
          </Pressable>
        </View>

        {profile ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            <Pressable onPress={() => router.push('/settings')} style={s.pillBtn} accessibilityRole="button" accessibilityLabel="Change wake time">
              <Body size={12} weight="heavy">Wake {pill(wakeFor(profile, today))}</Body>
            </Pressable>
            {college.map((b) => (
              <Pressable key={`${b.label}-${b.start}`} onPress={() => router.push('/settings')} style={s.pillBtn} accessibilityRole="button" accessibilityLabel={`Change ${b.label}`}>
                <Body size={12} weight="heavy">{b.label} {pill(`${Math.floor(b.start / 60)}:${String(b.start % 60).padStart(2, '0')}`)}–{pill(`${Math.floor(b.end / 60)}:${String(b.end % 60).padStart(2, '0')}`)}</Body>
              </Pressable>
            ))}
            <Pressable onPress={() => router.push('/settings')} style={s.pillBtn} accessibilityRole="button" accessibilityLabel="Change sleep time">
              <Body size={12} weight="heavy">Sleep {pill(profile.sleepTime)}</Body>
            </Pressable>
          </View>
        ) : null}

        <View style={[s.banner, { backgroundColor: dirty ? colors.peach : colors.mint }]}>
          {dirty ? null : (
            <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={onPastel.mint} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L19 7" /></Svg>
          )}
          <Body size={12} weight="heavy" color={dirty ? onPastel.peach : onPastel.mint} style={{ flex: 1 }}>
            {dirty ? 'Unsaved changes. Tap Save to keep this version.'
              : todayPlan ? `Today’s plan saved at ${savedAt} · kept in your history`
              : 'No plan yet. Add habits, or rebuild below.'}
          </Body>
        </View>
        {rows.some((r) => r.kind === 'habit') && !sel ? (
          <Body size={12} weight="heavy" color={colors.mute}>Tap a habit to move it earlier or later.</Body>
        ) : null}

        <View style={{ gap: 5 }}>
          {rows.map((r, idx) => {
            const nowLine = idx === nowAt ? <NowLine key={`now-${idx}`} /> : null;
            if (r.kind === 'block') {
              return (
                <View key={`b-${r.block.label}-${r.start}`}>
                {nowLine}
                <View style={s.line}>
                  <Body size={11} weight="heavy" color={colors.mute} style={s.time}>{shortTime(r.block.start)}</Body>
                  <View style={[s.slot, s.busy]}>
                    <Stripes />
                    <Body size={13} weight="heavy">{r.block.label} · {shortTime(r.block.start)}–{shortTime(r.block.end)}</Body>
                    <Body size={11} weight="heavy" color={onPastel.lilac}>Fixed time: nothing goes here</Body>
                  </View>
                </View>
                </View>
              );
            }
            const h = habitsById[r.item.habitId];
            const on = selected === h.id;
            const original = todayPlan?.items.find((i) => i.habitId === h.id);
            const moved = !!original && original.start !== r.item.start;
            const done = doneToday.has(h.id);
            return (
              <View key={h.id}>
              {nowLine}
              <View style={s.line}>
                <Body size={11} weight="heavy" color={moved ? '#C25A2F' : colors.mute} style={s.time}>{shortTime(r.item.start)}</Body>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                  accessibilityLabel={`${h.name} at ${formatMinutes(r.item.start)}. Tap to move.`}
                  onPress={() => { tapHaptic(); setSelected(on ? null : h.id); }}
                  style={[s.slot, s.movable, { backgroundColor: coaches[h.coach].color, borderColor: on ? colors.ink : 'transparent', opacity: done && !on ? 0.6 : 1 }]}
                >
                  <View style={{ flex: 1 }}>
                    <Body size={13} weight="heavy" style={done ? { textDecorationLine: 'line-through' } : undefined}>
                      {h.name} · {r.item.duration} min{miniToday.has(h.id) ? ' · MINI' : ''}
                    </Body>
                    <Body size={11} weight="heavy" color={onPastel.lilac}>{done ? 'Done today' : moved ? 'Moved by you' : h.preferredTime ? 'Near your usual time' : 'Fitted into a free gap'}</Body>
                  </View>
                  {done ? (
                    <View style={s.doneTick}>
                      <Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L19 7" /></Svg>
                    </View>
                  ) : (
                    // Up and down arrows: this habit can move earlier or later (tap, then use ±15).
                    <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={on ? colors.ink : colors.mute} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round">
                      <Path d="M8 9l4-4 4 4M8 15l4 4 4-4" />
                    </Svg>
                  )}
                </Pressable>
              </View>
              </View>
            );
          })}
          {rows.length > 0 && nowAt === -1 ? <NowLine /> : null}
        </View>

        <View style={{ flexDirection: 'row', gap: 8 }}>
          <Button title="This week" kind="outline" style={{ flex: 1 }} onPress={() => router.push('/week')} />
          <Button title="Calendar + modes" kind="outline" style={{ flex: 1 }} onPress={() => router.push('/life')} />
        </View>
        <Button title="Rebuild automatically" kind="soft" onPress={rebuildAsk} />
        <TabSpacer extra={120} />
      </ScrollView>

      {sel ? (
        <View style={[s.mover, { bottom: floatBottom }]}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
            <Body size={15} weight="heavy" color="#fff">Move {habitsById[sel.habitId]?.name}</Body>
            <Body size={12} weight="heavy" color={clash ? '#FFB38F' : colors.mint}>
              {clash ? `Overlaps ${clash}` : `${shortTime(sel.start)}–${shortTime(sel.start + sel.duration)} · free`}
            </Body>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            <MoveBtn label="−15 min" onPress={() => move(-15)} onLong={() => move(-60)} a11y="15 minutes earlier. Hold for an hour." />
            <MoveBtn label="+15 min" onPress={() => move(15)} onLong={() => move(60)} a11y="15 minutes later. Hold for an hour." />
            <MoveBtn label="Undo" dark disabled={!dirty} onPress={() => { tapHaptic(); setDraft(todayPlan?.items ?? []); setDirty(false); }} a11y="Undo" />
            <MoveBtn label="Save" accent onPress={saveWithToast} a11y="Save" disabled={!dirty} />
          </View>
          <Body size={11} weight="bold" color={colors.lilac}>Hold −15 or +15 to jump a whole hour.</Body>
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function MoveBtn({ label, onPress, onLong, a11y, dark, accent, disabled }: {
  label: string; onPress: () => void; onLong?: () => void; a11y: string; dark?: boolean; accent?: boolean; disabled?: boolean;
}) {
  return (
    <Pressable onPress={onPress} onLongPress={onLong} disabled={disabled} accessibilityRole="button" accessibilityLabel={a11y}
      style={({ pressed }) => [s.moveBtn, { backgroundColor: accent ? colors.accent : dark ? onPastel.lilac : colors.bg, opacity: disabled ? 0.45 : pressed ? 0.8 : 1 }]}>
      <Body size={13} weight="heavy" color={dark ? '#fff' : colors.ink}>{label}</Body>
    </Pressable>
  );
}

/** An orange line marking the current time. */
function NowLine() {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginVertical: 2 }} accessible accessibilityLabel="Now">
      <Body size={11} weight="heavy" color={colors.accent} style={{ width: 46, textAlign: 'right' }}>NOW</Body>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
      <View style={{ flex: 1, height: 2, backgroundColor: colors.accent, marginLeft: -4 }} />
    </View>
  );
}

/**
 * Diagonal stripes for fixed times (the mockup's hatched "busy" block).
 * We measure the card first (onLayout), then draw plain diagonal lines at that
 * exact size. An SVG <Pattern> with a rotate() transform and "100%" sizes is
 * drawn only partly on Android, which left the card looking half broken.
 */
function Stripes() {
  const [size, setSize] = useState({ w: 0, h: 0 });
  const gap = 22; // horizontal distance between stripes
  let d = '';
  // Each line runs from bottom-left to top-right; start left of the card so
  // the first corner is covered too.
  for (let x = -size.h; x < size.w + gap; x += gap) d += `M${x} ${size.h}L${x + size.h} 0`;
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      onLayout={(e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
    >
      {size.w > 0 ? (
        <Svg width={size.w} height={size.h}>
          <Rect width={size.w} height={size.h} fill="#EEE7DC" />
          <Path d={d} stroke="#E4DBCD" strokeWidth={8} />
        </Svg>
      ) : null}
    </View>
  );
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 10 },
  historyBtn: { minHeight: 40, flexDirection: 'row', alignItems: 'center', gap: 6, borderRadius: 12, backgroundColor: colors.soft, paddingHorizontal: 12 },
  pillBtn: { minHeight: 44, justifyContent: 'center', borderRadius: 99, backgroundColor: colors.lilac, paddingHorizontal: 12 },
  banner: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 12, paddingHorizontal: 10, paddingVertical: 7 },
  line: { flexDirection: 'row', gap: 8, alignItems: 'stretch' },
  time: { width: 46, textAlign: 'right', paddingTop: 8 },
  slot: { flex: 1, minHeight: 42, borderRadius: 12, paddingVertical: 5, paddingLeft: 10, paddingRight: 8, borderWidth: 2.5, borderColor: 'transparent', overflow: 'hidden' },
  movable: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  busy: { minHeight: 52, justifyContent: 'center', backgroundColor: '#EEE7DC', gap: 1 },
  mover: { position: 'absolute', left: 12, right: 12, backgroundColor: colors.ink, borderRadius: 24, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  doneTick: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  moveBtn: { flex: 1, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
