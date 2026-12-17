// "Your inbox" (mockup 12): log faster. Everything planned today whose time has
// passed but has no log yet, confirmable with one tap, and "Catch up on yesterday".
// The source tiles show Health Connect, bank SMS and Gmail (tap one to set it up),
// and "Added automatically" lists what they logged, each with Undo.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useFeedback } from '../src/components/feedback';
import { BackHeader, CheckIcon, Screen } from '../src/components/screen';
import { Body, Display, PressableScale } from '../src/components/ui';
import type { SeenRow } from '../src/data/auto';
import type { AutoSource } from '../src/logic/auto';
import { useAuto } from '../src/state/Auto';
import * as api from '../src/data/api';
import { addDays, dayKey, formatMinutes, nowMinutes, parseDay } from '../src/lib/time';
import type { DayPlan, Habit, PlanItem } from '../src/lib/types';
import { missedYesterday } from '../src/logic/adapt';
import { useApp } from '../src/state/AppData';
import { colors, onPastel } from '../src/theme';

const SOURCES: { id: AutoSource; name: string; sub: string; bg: string }[] = [
  { id: 'health', name: 'Health Connect', sub: 'Gym, steps, sleep, weight', bg: colors.mint },
  { id: 'sms', name: 'UPI SMS', sub: 'Bank payment messages', bg: colors.peach },
  { id: 'gmail', name: 'Gmail', sub: 'Receipts and bills', bg: colors.blush },
];
const SOURCE_NAME: Record<AutoSource, string> = { health: 'Health', sms: 'SMS', gmail: 'Gmail' };
const niceWhen = (iso: string) => {
  const d = new Date(iso);
  const day = dayKey(d) === dayKey() ? 'today' : dayKey(d) === addDays(dayKey(), -1) ? 'yesterday' : d.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return `${day} ${formatMinutes(d.getHours() * 60 + d.getMinutes())}`;
};
const CATCH_TONES = [colors.mint, colors.peach, colors.lilac, colors.blue];

/** A Date at `minutes` after midnight on a local day key. */
const at = (day: string, minutes: number) => { const d = parseDay(day); d.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0); return d; };
const amountFor = (h: Habit, item: PlanItem) => (h.unit === 'min' ? item.duration : null);

export default function Inbox() {
  const { todayItems, habitsById, logs, logHabit } = useApp();
  const { toast, celebrate } = useFeedback();
  const { settings, available, recent, undo, syncNow, syncing } = useAuto();
  const today = dayKey();
  const yesterday = addDays(today, -1);
  const [yPlan, setYPlan] = useState<DayPlan | null>(null);

  // Re-read on every visit (worked out inside, so it's still right after midnight).
  useFocusEffect(useCallback(() => {
    let alive = true;
    api.fetchLatestPlan(addDays(dayKey(), -1)).then((p) => { if (alive) setYPlan(p); }).catch(() => {});
    return () => { alive = false; };
  }, []));

  const now = nowMinutes();
  const doneToday = new Set(logs.filter((l) => l.logDate === today).map((l) => l.habitId));
  const toConfirm = todayItems.filter((i) => habitsById[i.habitId] && i.start + i.duration <= now && !doneToday.has(i.habitId));
  const missed = missedYesterday((yPlan?.items ?? []).map((i) => i.habitId), logs, yesterday).filter((id) => habitsById[id]);

  async function confirmToday(item: PlanItem) {
    const h = habitsById[item.habitId];
    await logHabit({ habitId: h.id, amount: amountFor(h, item), at: at(today, item.start + item.duration) });
    toast(`${h.name} logged`);
  }

  const shown = recent.slice(0, 8);

  async function checkNow() {
    const n = await syncNow();
    if (n > 0) celebrate('done');
    toast(n > 0 ? `Added ${n} automatically` : 'Nothing new');
  }

  async function undoRow(r: SeenRow) {
    try { await undo(r); celebrate('pop'); toast(`Removed ${r.label}`); }
    catch { toast('Could not undo. Try again online.'); }
  }

  async function catchUp(habitId: string) {
    const h = habitsById[habitId];
    const item = yPlan?.items.find((i) => i.habitId === habitId);
    await logHabit({ habitId, day: yesterday, amount: item ? amountFor(h, item) : null, at: at(yesterday, item ? item.start + item.duration : 20 * 60) });
    toast(`${h.name} logged for yesterday · streak kept`);
  }

  return (
    <Screen>
      <BackHeader kicker="AUTO-LOGGED FOR YOU" title="Your inbox" />

      <View style={s.grid}>
        {SOURCES.map((src) => {
          const on = !!settings[src.id]?.on;
          const status = on ? 'Connected' : available[src.id] ? 'Tap to connect' : 'Needs the installed app';
          return (
            <PressableScale key={src.id} onPress={() => router.push('/auto')} style={[s.source, { backgroundColor: src.bg }]}
              accessibilityRole="button" accessibilityLabel={`${src.name}: ${status}`}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={[s.dot, { backgroundColor: on ? '#3E9B6E' : '#B9AFC6' }]} />
                <Body size={14} weight="heavy">{src.name}</Body>
              </View>
              <Body size={11} weight="heavy" color={onPastel.lilac}>{src.sub}</Body>
              <Body size={11} weight="bold" color={on ? onPastel.mint : colors.mute}>{status}</Body>
            </PressableScale>
          );
        })}
        <PressableScale onPress={checkNow} disabled={syncing} style={[s.source, { backgroundColor: colors.blue, justifyContent: 'center' }]}
          accessibilityRole="button" accessibilityLabel="Check sources now">
          <Body size={14} weight="heavy">{syncing ? 'Checking…' : 'Check now'}</Body>
          <Body size={11} weight="heavy" color={onPastel.blue}>Also runs when you open the app</Body>
        </PressableScale>
      </View>

      {shown.length ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Display size={19}>Added automatically</Display>
            <Body size={12} weight="heavy" color={colors.mute}>last {shown.length}</Body>
          </View>
          {shown.map((r) => (
            <View key={`${r.source}:${r.ext_id}`} style={[s.row, r.undone && { opacity: 0.5 }]}>
              <View style={{ flex: 1 }}>
                <Body size={15} weight="heavy" style={r.undone ? { textDecorationLine: 'line-through' } : undefined}>{r.label}</Body>
                <Body size={12} weight="heavy" color={colors.mute}>{SOURCE_NAME[r.source]}{r.created_at ? ` · ${niceWhen(r.created_at)}` : ''}{r.undone ? ' · undone' : ''}</Body>
              </View>
              {!r.undone ? (
                <Pressable onPress={() => undoRow(r)} accessibilityRole="button" accessibilityLabel={`Undo ${r.label}`} style={s.undo}>
                  <Body size={13} weight="heavy">Undo</Body>
                </Pressable>
              ) : null}
            </View>
          ))}
        </>
      ) : null}

      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
        <Display size={19}>Confirm with one tap</Display>
        <Body size={12} weight="heavy" color={colors.mute}>{toConfirm.length} new</Body>
      </View>
      {toConfirm.length === 0 ? (
        <Body size={14} weight="bold" color={colors.mute}>All caught up. Anything planned shows up here once its time has passed.</Body>
      ) : toConfirm.map((item) => {
        const h = habitsById[item.habitId];
        return (
          <Pressable key={item.habitId} onLongPress={() => router.push({ pathname: '/log/[habitId]', params: { habitId: h.id } })}
            style={s.row} accessibilityHint="Hold to log it with a different time or amount">
            <View style={{ flex: 1 }}>
              <Body size={15} weight="heavy">{h.name}{h.unit === 'min' ? ` · ${item.duration} min` : ''}</Body>
              <Body size={12} weight="heavy" color={colors.mute}>Planned {formatMinutes(item.start)} · not logged yet</Body>
            </View>
            <Pressable onPress={() => confirmToday(item)} accessibilityRole="button" accessibilityLabel={`Yes, I did ${h.name}`} style={s.tick}>
              <CheckIcon />
            </Pressable>
          </Pressable>
        );
      })}

      {missed.length ? (
        <View style={s.catch}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <Display size={19}>Catch up on yesterday</Display>
            <Body size={12} weight="heavy" color={colors.mute}>{missed.length} not logged</Body>
          </View>
          <Body size={14} weight="heavy">Did these happen? Logging late still saves your streak.</Body>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {missed.map((id, i) => (
              <Pressable key={id} onPress={() => catchUp(id)} accessibilityRole="button" accessibilityLabel={`Yes, ${habitsById[id].name} happened yesterday`}
                style={[s.yes, { backgroundColor: CATCH_TONES[i % CATCH_TONES.length] }]}>
                <Body size={14} weight="heavy">{habitsById[id].name} · yes</Body>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  source: { width: '48.5%', borderRadius: 16, paddingVertical: 8, paddingHorizontal: 12, gap: 1 },
  undo: { minHeight: 44, minWidth: 64, borderRadius: 12, borderWidth: 2, borderColor: colors.ink, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
  dot: { width: 8, height: 8, borderRadius: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, paddingVertical: 10, paddingLeft: 14, paddingRight: 10, minHeight: 64 },
  tick: { width: 44, height: 44, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  catch: { backgroundColor: colors.butter, borderRadius: 22, padding: 14, gap: 8 },
  yes: { flexGrow: 1, minWidth: '45%', height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 10 },
});
