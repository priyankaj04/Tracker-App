// History, "Previously on…" (mockup 10): pick one of the last 6 days and compare
// its plan with what you actually logged. Tap a row to fix or delete its logs.
// "Reuse for tomorrow" copies that day's plan as tomorrow's first version.
import { router } from 'expo-router';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Sheet, useFeedback } from '../../src/components/feedback';
import { Body, Button, Display, StickerSlot } from '../../src/components/ui';
import { fetchPlanVersions } from '../../src/data/api';
import { WEEKDAY_SHORT, addDays, dayKey, formatMinutes, parseDay, prettyDay } from '../../src/lib/time';
import type { CoachId, DayPlan, LogEntry } from '../../src/lib/types';
import { episodeNumber, episodeTitle } from '../../src/logic/episode';
import { historyRows, shortTime } from '../../src/logic/history';
import { useApp } from '../../src/state/AppData';
import { useStickerOfDay } from '../../src/state/useStickerOfDay';
import { colors, onPastel } from '../../src/theme';
import { TabSpacer } from '../../src/components/screen';

const DAYS_SHOWN = 6;
const TONE = { ok: onPastel.mint, moved: '#B4532A', skipped: '#8A3A3A' };
const STRONG: Record<CoachId, string> = { chandler: '#7FAEE6', joey: '#F2CD4A', ross: '#EE9AB4', phoebe: '#6CC9A0', rachel: '#F4A57E', monica: '#B9A5EC' };
const WEEKDAY_LONG = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const minuteOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };
const clock = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

export default function History() {
  const { logs, habitsById, profile, deleteLog, savePlanFor } = useApp();
  const { toast, confirm } = useFeedback();
  const today = dayKey();
  const days = useMemo(() => Array.from({ length: DAYS_SHOWN }, (_, i) => addDays(today, i - DAYS_SHOWN + 1)), [today]);
  const [day, setDay] = useState(addDays(today, -1));
  const [versions, setVersions] = useState<DayPlan[]>([]);
  const [loading, setLoading] = useState(false);
  const [editHabit, setEditHabit] = useState<string | null>(null);
  const [showPlans, setShowPlans] = useState(false);
  const { sticker, uri: stickerUri } = useStickerOfDay(day);

  const load = useCallback(async (key: string) => {
    setLoading(true);
    try { setVersions(await fetchPlanVersions(key)); } catch { setVersions([]); }
    setLoading(false);
  }, []);
  useEffect(() => { void load(day); }, [day, load]);

  const dayLogs = logs.filter((l) => l.logDate === day);
  const { rows, done, moved, skipped } = historyRows(versions, dayLogs, habitsById, minuteOf);
  const planned = new Set(versions.at(-1)?.items.map((i) => i.habitId) ?? []);
  const extra = dayLogs.filter((l) => !planned.has(l.habitId));
  const firstDay = logs.length ? logs.map((l) => l.logDate).sort()[0] : today;
  const title = episodeTitle(profile?.displayName ?? 'You', dayLogs, habitsById, rows.length > 0 && skipped === 0);

  // Dot under each day: green = everything planned done, yellow = some, grey = nothing yet.
  const dotFor = (k: string) => {
    const any = logs.some((l) => l.logDate === k);
    if (k === day && rows.length) return skipped === 0 ? '#6CC9A0' : any ? '#F2CD4A' : '#B9AFC6';
    return any ? '#6CC9A0' : '#B9AFC6';
  };

  const note = versions.length === 0 ? (loading ? 'Loading…' : 'No plan was saved this day. Logs still count.')
    : versions.length === 1 ? `Plan saved ${clock(versions[0].createdAt)}. Every version of each day is kept.`
    : `Plan saved ${clock(versions[0].createdAt)}, then edited ${versions.length - 1} time${versions.length > 2 ? 's' : ''} (last at ${clock(versions.at(-1)!.createdAt)}). Every version of each day is kept.`;

  async function reuse() {
    const items = versions.at(-1)?.items;
    if (!items?.length) return toast('No plan that day to reuse.');
    const tomorrow = addDays(today, 1);
    const ok = await confirm({ title: 'Reuse for tomorrow?', message: `Tomorrow starts with ${WEEKDAY_LONG[parseDay(day).getDay()]}’s plan (${items.length} habits). You can still move things.`, confirmLabel: 'Reuse plan' });
    if (!ok) return;
    try {
      await savePlanFor(tomorrow, items.map(({ habitId, start, duration }) => ({ habitId, start, duration })));
      toast('Tomorrow’s plan is ready');
    } catch {
      toast('Needs internet to check tomorrow’s plan. Try again online.');
    }
  }

  async function removeLog(l: LogEntry) {
    const h = habitsById[l.habitId];
    const ok = await confirm({ title: 'Delete this log?', message: `${h?.name ?? 'Log'} at ${clock(l.loggedAt)}. Its cups go too. This can’t be undone.`, confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    await deleteLog(l.id);
    toast('Log deleted');
  }

  const editLogs = editHabit ? dayLogs.filter((l) => l.habitId === editHabit) : [];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.navigate('/plan'))} accessibilityRole="button" accessibilityLabel="Back to today" style={s.back}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5l-7 7 7 7" /></Svg>
          </Pressable>
          <View>
            <Body size={12} weight="heavy" color={colors.primary}>PREVIOUSLY ON…</Body>
            <Display size={28} style={{ lineHeight: 30 }}>Your day history</Display>
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 6 }}>
          {days.map((k) => {
            const on = k === day;
            return (
              <Pressable key={k} onPress={() => setDay(k)} accessibilityRole="button" accessibilityState={{ selected: on }}
                accessibilityLabel={prettyDay(k)} style={[s.day, { backgroundColor: on ? colors.ink : colors.soft }]}>
                <Body size={12} weight="heavy" color={on ? '#fff' : colors.ink}>{WEEKDAY_SHORT[parseDay(k).getDay()]}</Body>
                <Body size={16} weight="heavy" color={on ? '#fff' : colors.ink} style={{ lineHeight: 18 }}>{parseDay(k).getDate()}</Body>
                <View style={[s.dot, { backgroundColor: dotFor(k) }]} />
              </Pressable>
            );
          })}
        </View>

        <View style={s.hero}>
          <View style={{ flex: 1 }}>
            <Body size={12} weight="heavy" color={onPastel.blue}>{prettyDay(day).replace(',', '').toUpperCase()} · EPISODE {episodeNumber(firstDay, day)}</Body>
            <Display size={21} style={{ lineHeight: 23, marginTop: 2, marginBottom: 6 }}>{title}</Display>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {rows.length ? <Chip>{done} of {rows.length} done</Chip> : <Chip>{dayLogs.length} logs</Chip>}
              {moved ? <Chip>{moved} moved</Chip> : null}
              {skipped ? <Chip>{skipped} skipped</Chip> : null}
            </View>
          </View>
          <StickerSlot label="Sticker that day" size={84} tint={colors.bg} tilt={-5} radius={20} uri={stickerUri} cacheKey={sticker?.id} />
        </View>

        {rows.length ? (
          <View style={s.headRow}>
            <Body size={11} weight="heavy" color={colors.mute} style={{ flex: 1 }}>Habit</Body>
            <Body size={11} weight="heavy" color={colors.mute} style={s.col}>Planned</Body>
            <Body size={11} weight="heavy" color={colors.mute} style={s.col}>Actual</Body>
          </View>
        ) : null}
        <View style={{ gap: 6, marginTop: -6 }}>
          {rows.map((r) => {
            const h = habitsById[r.habitId];
            return (
              <Pressable key={r.habitId} onPress={() => setEditHabit(r.habitId)} style={s.row} accessibilityRole="button"
                accessibilityLabel={`${h.name}: ${r.status}. Tap to edit its logs.`}>
                <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <View style={[s.swatch, { backgroundColor: STRONG[h.coach] }]} />
                  <View style={{ flex: 1 }}>
                    <Body size={13} weight="heavy" numberOfLines={1}>{h.name}{r.mini ? ' · MINI' : ''}</Body>
                    <Body size={11} weight="heavy" color={TONE[r.tone]}>{r.status}</Body>
                  </View>
                </View>
                <Body size={12} weight="heavy" color={colors.mute} style={s.col}>{shortTime(r.planned)}</Body>
                <Body size={12} weight="heavy" style={s.col}>{r.actual === null ? '—' : shortTime(r.actual)}</Body>
              </Pressable>
            );
          })}
          {extra.map((l) => (
            <Pressable key={l.id} onPress={() => setEditHabit(l.habitId)} style={s.row} accessibilityRole="button">
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <View style={[s.swatch, { backgroundColor: habitsById[l.habitId] ? STRONG[habitsById[l.habitId].coach] : colors.line }]} />
                <View style={{ flex: 1 }}>
                  <Body size={13} weight="heavy" numberOfLines={1}>{habitsById[l.habitId]?.name ?? 'Old habit'}</Body>
                  <Body size={11} weight="heavy" color={TONE.ok}>Bonus · not in the plan{l.isMini ? ' · MINI' : ''}</Body>
                </View>
              </View>
              <Body size={12} weight="heavy" color={colors.mute} style={s.col}>—</Body>
              <Body size={12} weight="heavy" style={s.col}>{shortTime(minuteOf(l.loggedAt))}</Body>
            </Pressable>
          ))}
        </View>

        <Body size={12} weight="heavy" color={colors.mute} style={{ lineHeight: 17 }}>{note}</Body>

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 6 }}>
          <Button title={`See ${day === today ? 'today' : WEEKDAY_LONG[parseDay(day).getDay()]}’s plan`} kind="outline" style={s.half} onPress={() => setShowPlans(true)} disabled={!versions.length} />
          <Button title="Reuse for tomorrow" kind="accent" style={s.half} onPress={reuse} disabled={!versions.length} />
        </View>
        <TabSpacer />
      </ScrollView>

      <Sheet visible={editHabit !== null} onClose={() => setEditHabit(null)} kicker={`EDIT PAST LOGS · ${prettyDay(day).toUpperCase()}`}
        title={editHabit ? habitsById[editHabit]?.name ?? 'Logs' : 'Logs'}>
        {editLogs.length === 0 ? <Body size={14} color={colors.mute}>Nothing logged for this one that day.</Body> : null}
        {editLogs.map((l) => (
          <View key={l.id} style={s.logRow}>
            <View style={{ flex: 1 }}>
              <Body size={14} weight="heavy">{clock(l.loggedAt)}{l.isMini ? ' · MINI' : ''}</Body>
              <Body size={12} color={colors.mute}>
                {[l.durationSec ? `${Math.round(l.durationSec / 60)} min timed` : null, l.amount ? `${l.amount} ${habitsById[l.habitId]?.unit ?? ''}` : null, `${l.cups} cups`, l.note].filter(Boolean).join(' · ')}
              </Body>
            </View>
            <Button title="Delete" kind="soft" onPress={() => removeLog(l)} />
          </View>
        ))}
      </Sheet>

      <Sheet visible={showPlans} onClose={() => setShowPlans(false)} kicker={prettyDay(day).toUpperCase()} title="Every version">
        {[...versions].reverse().map((v) => (
          <View key={v.id} style={s.version}>
            <Body size={13} weight="heavy">v{v.version} · {clock(v.createdAt)} · {v.source === 'auto' ? 'built automatically' : 'edited by you'}</Body>
            {v.items.filter((i) => habitsById[i.habitId]).map((i) => (
              <Body key={i.habitId} size={12} color={colors.mute}>{formatMinutes(i.start)} · {habitsById[i.habitId].name} · {i.duration} min</Body>
            ))}
          </View>
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

function Chip({ children }: { children: React.ReactNode }) {
  return <View style={s.chip}><Body size={12} weight="heavy">{children}</Body></View>;
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  day: { flex: 1, height: 56, borderRadius: 16, alignItems: 'center', justifyContent: 'center', gap: 1 },
  dot: { width: 6, height: 6, borderRadius: 3 },
  hero: { backgroundColor: colors.blue, borderRadius: 22, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 12 },
  chip: { backgroundColor: colors.bg, borderRadius: 99, paddingVertical: 3, paddingHorizontal: 9 },
  headRow: { flexDirection: 'row', gap: 8, paddingHorizontal: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 10, paddingVertical: 5, minHeight: 44 },
  swatch: { width: 10, height: 10, borderRadius: 5 },
  col: { width: 64, textAlign: 'right' },
  half: { flex: 1, height: 52, borderRadius: 16 },
  logRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, padding: 10 },
  version: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 16, padding: 12, gap: 2 },
});
