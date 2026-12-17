// "Fit life around it" (mockup 14): the phone calendar, modes and mini versions.
//  - Calendar: events from every calendar on the phone (Google Calendar syncs into it)
//    block time, so no habit is planned over them. Read only.
//  - Modes: Exam (only priority habits), Travel (everything runs as its mini version),
//    Sick day (nothing planned). Mode days never break a streak.
// Opened from Settings and from the Plan tab.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet, useFeedback } from '../src/components/feedback';
import { DayStepper, Switch } from '../src/components/inputs';
import { MiniSheet } from '../src/components/MiniSheet';
import { BackHeader, Panel, Screen } from '../src/components/screen';
import { Body, Button } from '../src/components/ui';
import { eventSpans } from '../src/data/extras';
import { MONTH_SHORT, WEEKDAY_SHORT, addDays, dayKey, parseDay } from '../src/lib/time';
import type { Habit, Mode, ModeKind } from '../src/lib/types';
import { shortTime } from '../src/logic/history';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { colors, onPastel } from '../src/theme';
import { friendlyError } from '../src/lib/net';

const MODES: { kind: ModeKind; name: string; sub: string; days: number }[] = [
  { kind: 'exam', name: 'Exam mode', sub: 'Only your priority habits. Others pause, streaks frozen.', days: 7 },
  { kind: 'travel', name: 'Travel mode', sub: 'Everything runs as its mini version.', days: 3 },
  { kind: 'sick', name: 'Sick day', sub: 'Rest. Nothing counts against you today.', days: 1 },
];
const range = (m: Mode) => {
  const a = parseDay(m.fromDay); const b = parseDay(m.toDay);
  if (m.fromDay === m.toDay) return `${a.getDate()} ${MONTH_SHORT[a.getMonth()]}`;
  return a.getMonth() === b.getMonth() ? `${a.getDate()}–${b.getDate()} ${MONTH_SHORT[b.getMonth()]}` : `${a.getDate()} ${MONTH_SHORT[a.getMonth()]}–${b.getDate()} ${MONTH_SHORT[b.getMonth()]}`;
};
const dayLabel = (d: string) => `${WEEKDAY_SHORT[parseDay(d).getDay()]} ${parseDay(d).getDate()}`;
const weekdaysLabel = (w: number[]) => {
  const key = [...w].sort().join('');
  if (key === '12345') return 'Mon–Fri';
  if (key === '0123456') return 'Every day';
  if (key === '06') return 'Weekends';
  return w.map((d) => WEEKDAY_SHORT[d]).join(' ');
};

export default function Life() {
  const { profile, blocks, habits, todayPlan, replanToday } = useApp();
  const { events, modes, saveMode, deleteMode, setUseCalendar, missing } = useExtras();
  const { toast, confirm } = useFeedback();
  const today = dayKey();
  const [editing, setEditing] = useState<{ kind: ModeKind; mode: Mode | null } | null>(null);
  const [mini, setMini] = useState<Habit | null>(null);
  const useCal = !!profile?.useCalendar;

  // Current or next mode of each kind (ignoring ones that are over).
  const activeOf = (k: ModeKind) => modes.filter((m) => m.kind === k && m.toDay >= today).sort((a, b) => a.fromDay.localeCompare(b.fromDay))[0] ?? null;

  /** After a change that touches today, offer to rebuild today's plan with the new mode. */
  async function refreshToday(nextModes: Mode[]) {
    const mode = nextModes.filter((m) => m.fromDay <= today && m.toDay >= today).at(-1)?.kind ?? null;
    if (todayPlan?.source === 'user') {
      const ok = await confirm({ title: 'Rebuild today’s plan?', message: 'You moved things today by hand. The old version stays in History.', confirmLabel: 'Rebuild', cancelLabel: 'Not now' });
      if (!ok) return;
    }
    await replanToday(undefined, { events: eventSpans(events, today), mode });
  }

  async function saveRange(kind: ModeKind, from: string, to: string, existing: Mode | null) {
    const m: Mode = { id: existing?.id ?? '', kind, fromDay: from, toDay: to };
    await saveMode(existing ? m : { kind, fromDay: from, toDay: to });
    setEditing(null);
    const name = MODES.find((x) => x.kind === kind)!.name;
    toast(`${name} on · ${range(m)}`);
    const touchesToday = from <= today && to >= today;
    const touchedBefore = !!existing && existing.fromDay <= today && existing.toDay >= today;
    if (touchesToday || touchedBefore) await refreshToday([...modes.filter((x) => x.id !== existing?.id), m]);
  }

  async function turnOff(m: Mode) {
    const name = MODES.find((x) => x.kind === m.kind)!.name;
    const ok = await confirm({ title: `Turn off ${name.toLowerCase()}?`, message: m.fromDay <= today ? 'Days already passed stay saved for your streak.' : 'It won’t start.', confirmLabel: 'Turn off' });
    if (!ok) return;
    let next: Mode[];
    if (m.fromDay < today) { // keep the days that already happened
      const ended = { ...m, toDay: addDays(today, -1) };
      await saveMode(ended);
      next = modes.map((x) => (x.id === m.id ? ended : x));
    } else {
      await deleteMode(m.id);
      next = modes.filter((x) => x.id !== m.id);
    }
    toast(`${name} off`);
    if (m.fromDay <= today && m.toDay >= today) await refreshToday(next);
  }

  async function toggleCalendar() {
    try {
      const ok = await setUseCalendar(!useCal);
      if (!ok) { toast('Allow calendar access in Android settings to use this'); return; }
      toast(useCal ? 'Calendar off' : 'Calendar on · events now block time');
    } catch (e) {
      toast(missing ? 'Run 3_more.sql in Supabase first' : friendlyError(e, 'Could not save'));
    }
  }

  const fixed = blocks.map((b) => ({ when: weekdaysLabel(b.weekdays), what: `${b.label} · ${b.startTime.slice(0, 5).replace(/^0/, '')}–${b.endTime.slice(0, 5).replace(/^0/, '')}` }));
  const upcoming = events.slice(0, 6).map((e) => ({ when: dayLabel(e.day), what: e.allDay ? `${e.title} · all day` : `${e.title} · ${shortTime(e.start)}–${shortTime(e.end)}` }));
  const withMini = habits.filter((h) => h.miniVersion);

  return (
    <Screen>
      <BackHeader kicker="PLAN SETTINGS" title="Fit life around it" />

      <Panel bg={colors.blue} title="Google Calendar" right={useCal ? 'connected' : 'off'}>
        <Body size={12} weight="heavy" color={onPastel.lilac}>These block time, so no habit is planned over them:</Body>
        <View style={{ gap: 5 }}>
          {[...fixed, ...(useCal ? upcoming : [])].map((r, i) => (
            <View key={i} style={{ flexDirection: 'row', gap: 8 }}>
              <Body size={13} weight="heavy" color={colors.mute} style={{ width: 70 }}>{r.when}</Body>
              <Body size={13} weight="heavy" style={{ flex: 1 }}>{r.what}</Body>
            </View>
          ))}
          {useCal && !upcoming.length ? <Body size={13} weight="bold" color={colors.mute}>No events in the next two weeks.</Body> : null}
        </View>
        <Pressable onPress={toggleCalendar} accessibilityRole="switch" accessibilityState={{ checked: useCal }} style={s.row}>
          <View style={{ flex: 1 }}>
            <Body size={14} weight="heavy">Use my phone’s calendar</Body>
            <Body size={12} weight="heavy" color={onPastel.lilac}>Google Calendar events on this phone. Read only.</Body>
          </View>
          <Switch on={useCal} />
        </Pressable>
      </Panel>

      <Panel title="Modes">
        {MODES.map((m) => {
          const active = activeOf(m.kind);
          return (
            <Pressable key={m.kind} onPress={() => (active ? turnOff(active) : setEditing({ kind: m.kind, mode: null }))}
              onLongPress={() => active && setEditing({ kind: m.kind, mode: active })}
              accessibilityRole="switch" accessibilityState={{ checked: !!active }} accessibilityHint={active ? 'Hold to change the dates' : undefined} style={s.row}>
              <View style={{ flex: 1 }}>
                <Body size={14} weight="heavy">{m.name} <Body size={12} weight="heavy" color={colors.primary}>{active ? range(active) : 'Off'}</Body></Body>
                <Body size={12} weight="heavy" color={colors.mute}>{m.sub}</Body>
              </View>
              <Switch on={!!active} />
            </Pressable>
          );
        })}
        <Body size={11} weight="bold" color={colors.mute}>Hold a mode that’s on to change its dates.</Body>
      </Panel>

      <Panel title="Mini versions" right="tap to edit">
        {withMini.length === 0 ? <Body size={13} weight="bold" color={colors.mute}>No mini versions yet. Add one to any habit in Habits.</Body> : null}
        {withMini.map((h, i) => (
          <Pressable key={h.id} onPress={() => setMini(h)} accessibilityRole="button" accessibilityLabel={`${h.name}: ${h.miniVersion}. Edit.`}
            style={[s.miniRow, i < withMini.length - 1 && s.divider]}>
            <Body size={13} weight="heavy">{h.name}</Body>
            <Body size={13} weight="heavy" color={colors.primary} style={{ flex: 1, textAlign: 'right' }} numberOfLines={1}>{h.miniVersion}</Body>
          </Pressable>
        ))}
      </Panel>

      <ModeSheet open={!!editing} kind={editing?.kind ?? 'exam'} mode={editing?.mode ?? null} today={today}
        onClose={() => setEditing(null)} onSave={saveRange} />
      <MiniSheet habit={mini} setHabit={setMini} />
    </Screen>
  );
}

function ModeInner({ kind, mode, today, onClose, onSave }: {
  kind: ModeKind; mode: Mode | null; today: string; onClose: () => void;
  onSave: (kind: ModeKind, from: string, to: string, existing: Mode | null) => Promise<void>;
}) {
  const info = MODES.find((m) => m.kind === kind)!;
  const [from, setFrom] = useState(mode?.fromDay ?? today);
  const [to, setTo] = useState(mode?.toDay ?? addDays(today, info.days - 1));
  return (
    <Sheet visible onClose={onClose} kicker="MODE" title={info.name}
      footer={<Button title={mode ? 'Save dates' : `Turn on ${info.name.toLowerCase()}`} kind="accent" onPress={() => onSave(kind, from, to < from ? from : to, mode)} />}>
      <Body size={14} weight="bold" color={colors.mute}>{info.sub}</Body>
      <DayStepper label="From" value={from} min={mode ? undefined : today} onChange={(v) => { setFrom(v); if (to < v) setTo(v); }} />
      <DayStepper label="Until (including)" value={to} min={from} onChange={setTo} />
    </Sheet>
  );
}
function ModeSheet(props: { open: boolean } & Parameters<typeof ModeInner>[0]) {
  return props.open ? <ModeInner {...props} /> : null;
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  miniRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  divider: { borderBottomWidth: 1, borderBottomColor: colors.line },
});
