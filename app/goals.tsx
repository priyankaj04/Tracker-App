// "Where this is going" (mockup 15): goals with predictions.
//   weight     target kg, predicted from your weigh-ins (straight-line trend)
//   count      e.g. learn 5 songs: tap − / + as you go
//   checklist  topics to tick off
// The maths lives in src/logic/insights.ts (weightTrend, predictDay, earlyLate).
import { GrowBar } from '../src/components/motion';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import { Sheet, useFeedback, useEdited } from '../src/components/feedback';
import { DayStepper, Field, Segmented } from '../src/components/inputs';
import { BackHeader, CheckIcon, Panel, Screen } from '../src/components/screen';
import { Body, Button } from '../src/components/ui';
import { MONTH_SHORT, addDays, dayKey, daysBetween, parseDay } from '../src/lib/time';
import type { Goal, GoalItem, GoalKind, Habit, LogEntry } from '../src/lib/types';
import { earlyLate, predictDay, weightTrend } from '../src/logic/insights';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { colors, onPastel } from '../src/theme';

const MONTH_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const nice = (d: string) => `${parseDay(d).getDate()} ${MONTH_LONG[parseDay(d).getMonth()]}`;
const monthOf = (d: string) => MONTH_LONG[parseDay(d).getMonth()];
const kg = (n: number) => `${Math.round(n * 10) / 10} kg`;

/** Weigh-ins from the kg habit (latest per day). */
function weighIns(logs: LogEntry[], habitId: string | null) {
  const byDay = new Map<string, number>();
  for (const l of [...logs].sort((a, b) => a.loggedAt.localeCompare(b.loggedAt))) {
    if (l.habitId === habitId && l.amount != null) byDay.set(l.logDate, l.amount);
  }
  return [...byDay].map(([day, v]) => ({ day, kg: v })).sort((a, b) => a.day.localeCompare(b.day));
}

export default function Goals() {
  const { habits, logs } = useApp();
  const { goals, saveGoal, deleteGoal, missing } = useExtras();
  const { toast, confirm, celebrate } = useFeedback();
  const [editing, setEditing] = useState<{ goal: Goal | null } | null>(null);
  const kgHabits = habits.filter((h) => h.unit === 'kg');

  async function bump(g: Goal, by: number) {
    const progress = Math.max(0, Math.min(g.target ?? 9999, g.progress + by));
    await saveGoal({ ...g, progress });
    if (g.target && progress >= g.target && g.progress < g.target) { celebrate('cheer'); toast(`${g.title}: done!`); }
    else if (by > 0) celebrate('pop');
  }
  async function tick(g: Goal, i: number) {
    const items = g.items.map((it, j) => (j === i ? { ...it, done: !it.done } : it));
    await saveGoal({ ...g, items, progress: items.filter((x) => x.done).length });
    if (items.every((x) => x.done) && !g.items.every((x) => x.done)) { celebrate('cheer'); toast(`${g.title}: every topic done!`); }
    else celebrate('pop');
  }

  return (
    <Screen>
      <BackHeader kicker="GOALS · WITH PREDICTIONS" title="Where this is going" />
      {missing ? <Body size={13} weight="heavy" color={onPastel.peach}>Run supabase/migrations/3_more.sql in Supabase to save goals.</Body> : null}
      {goals.length === 0 ? (
        <Body size={14} weight="bold" color={colors.mute}>No goals yet. A weight target, a number of songs or a list of topics all work.</Body>
      ) : null}

      {goals.map((g) => {
        const open = () => setEditing({ goal: g });
        if (g.kind === 'weight') return <WeightGoal key={g.id} goal={g} logs={logs} onPress={open} />;
        if (g.kind === 'count') {
          const target = g.target ?? 1;
          return (
            <Pressable key={g.id} onPress={open} accessibilityRole="button" accessibilityHint="Edit this goal">
              <Panel bg={colors.mint} title={g.title} right={`${g.progress} of ${target}`}>
                <GrowBar value={g.progress / target} color="#2F8A5F" track="#fff" height={12} />
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                  <Body size={13} weight="heavy" color={onPastel.mint} style={{ flex: 1 }}>{countLine(g)}</Body>
                  <Pressable onPress={() => bump(g, -1)} accessibilityRole="button" accessibilityLabel="One less" style={s.mini}><Body size={18} weight="heavy">−</Body></Pressable>
                  <Pressable onPress={() => bump(g, 1)} accessibilityRole="button" accessibilityLabel="One more" style={[s.mini, { backgroundColor: colors.ink }]}><Body size={18} weight="heavy" color="#fff">+</Body></Pressable>
                </View>
              </Panel>
            </Pressable>
          );
        }
        const done = g.items.filter((x) => x.done).length;
        return (
          <Panel key={g.id} bg={colors.blue} title={g.title} right={`${done} of ${g.items.length} topics`} onRightPress={open}>
            {g.items.map((it, i) => (
              <Pressable key={i} onPress={() => tick(g, i)} accessibilityRole="checkbox" accessibilityState={{ checked: it.done }} style={s.check}>
                <View style={[s.box, it.done && { backgroundColor: colors.ink }]}>{it.done ? <CheckIcon size={14} /> : null}</View>
                <Body size={13} weight="heavy" color={it.done ? colors.mute : colors.ink} style={it.done ? { textDecorationLine: 'line-through' } : undefined}>{it.text}</Body>
              </Pressable>
            ))}
          </Panel>
        );
      })}

      <Button title="+ New goal" kind="accent" style={s.big} onPress={() => setEditing({ goal: null })} />

      <GoalSheet open={!!editing} goal={editing?.goal ?? null} kgHabits={kgHabits} onClose={() => setEditing(null)}
        onSave={async (g) => { await saveGoal(g); setEditing(null); toast(g.id ? 'Goal updated' : 'Goal added'); }}
        onDelete={async (g) => {
          const ok = await confirm({ title: `Delete “${g.title}”?`, message: 'This can’t be undone.', confirmLabel: 'Delete', destructive: true });
          if (!ok) return;
          await deleteGoal(g.id); setEditing(null); toast('Goal deleted');
        }} />
    </Screen>
  );
}

function countLine(g: Goal) {
  const left = Math.max(0, (g.target ?? 0) - g.progress);
  if (left === 0) return 'Done. Time for a new one?';
  if (!g.dueDate) return `${left} to go.`;
  const days = daysBetween(dayKey(), g.dueDate);
  if (days <= 0) return `${left} to go. The date has passed: move it, no shame.`;
  return `${left} to go by ${nice(g.dueDate)}: about one every ${Math.max(1, Math.floor(days / left))} days.`;
}

function WeightGoal({ goal, logs, onPress }: { goal: Goal; logs: LogEntry[]; onPress: () => void }) {
  const today = dayKey();
  const points = useMemo(() => weighIns(logs, goal.habitId), [logs, goal.habitId]);
  const trend = weightTrend(points);
  const latest = points.at(-1)?.kg ?? null;
  const target = goal.target ?? 0;
  const arrive = trend ? predictDay(trend, target, today) : null;
  const title = `Weight: ${kg(target)}${goal.dueDate ? ` by ${monthOf(goal.dueDate)}` : ''}`;
  let line: string;
  if (!trend) line = 'Weigh in a few times over a week or more and a prediction shows up here.';
  else if (!arrive) line = `At your current pace you’re moving away from ${kg(target)}. One week doesn’t make a trend: keep logging.`;
  else line = `At your current pace you reach ${kg(target)} around ${nice(arrive)}${goal.dueDate ? `, ${earlyLate(arrive, goal.dueDate)}` : ''}.`;

  // Chart: past weigh-ins solid, then a dashed line to the predicted day.
  const W = 300; const H = 64;
  const end = arrive ?? goal.dueDate ?? addDays(today, 30);
  const first = points[0]?.day ?? today;
  const span = Math.max(1, daysBetween(first, end));
  const values = [...points.map((p) => p.kg), target];
  const lo = Math.min(...values); const hi = Math.max(...values);
  const x = (d: string) => (daysBetween(first, d) / span) * (W - 10) + 5;
  const y = (v: number) => (hi === lo ? H / 2 : 6 + ((hi - v) / (hi - lo)) * (H - 12));
  const solid = points.map((p, i) => `${i ? 'L' : 'M'}${x(p.day).toFixed(1)} ${y(p.kg).toFixed(1)}`).join(' ');
  const last = points.at(-1);

  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${title}. ${line}`}>
      <Panel bg={colors.peach} title={title} right={latest != null ? `${kg(latest)} now` : 'no weigh-ins yet'}>
        {points.length >= 2 && last ? (
          <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
            <Path d={solid} fill="none" stroke={colors.ink} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round" />
            {arrive ? <Path d={`M${x(last.day)} ${y(last.kg)} L${x(arrive)} ${y(target)}`} fill="none" stroke={colors.ink} strokeWidth={3} strokeDasharray="6 6" strokeLinecap="round" /> : null}
            <Circle cx={x(last.day)} cy={y(last.kg)} r={5} fill={colors.accent} />
            {arrive ? <Circle cx={x(arrive)} cy={y(target)} r={5} fill="#fff" stroke={colors.ink} strokeWidth={2} /> : null}
          </Svg>
        ) : null}
        <Body size={13} weight="heavy" color={onPastel.peach}>{line}</Body>
      </Panel>
    </Pressable>
  );
}

function GoalInner({ goal, kgHabits, onClose, onSave, onDelete }: {
  goal: Goal | null; kgHabits: Habit[]; onClose: () => void;
  onSave: (g: Omit<Goal, 'id'> & { id?: string }) => Promise<void>; onDelete: (g: Goal) => Promise<void>;
}) {
  const [kind, setKind] = useState<GoalKind>(goal?.kind ?? (kgHabits.length ? 'weight' : 'count'));
  const [title, setTitle] = useState(goal?.title ?? '');
  const [target, setTarget] = useState(goal?.target != null ? String(goal.target) : '');
  const [due, setDue] = useState<string | null>(goal?.dueDate ?? null);
  const [habitId, setHabitId] = useState<string | null>(goal?.habitId ?? kgHabits[0]?.id ?? null);
  const [items, setItems] = useState((goal?.items ?? []).map((i) => i.text).join('\n'));
  const t = Number(target);
  const list: GoalItem[] = items.split('\n').map((x) => x.trim()).filter(Boolean).slice(0, 30)
    .map((text) => ({ text, done: goal?.items.find((i) => i.text === text)?.done ?? false }));
  const valid = kind === 'weight' ? t > 20 && t < 300 && !!habitId
    : kind === 'count' ? title.trim().length > 0 && t >= 1 : title.trim().length > 0 && list.length > 0;

  function save() {
    void onSave({
      id: goal?.id, kind, title: kind === 'weight' ? `Weight ${t} kg` : title.trim(), habitId: kind === 'weight' ? habitId : null,
      target: kind === 'checklist' ? list.length : t, dueDate: due,
      progress: kind === 'checklist' ? list.filter((i) => i.done).length : goal?.progress ?? 0, items: kind === 'checklist' ? list : [],
    });
  }

  const dirty = useEdited([kind, title, target, due, habitId, items]);
  return (
    <Sheet visible tall dirty={dirty} onClose={onClose} kicker={goal ? 'EDIT GOAL' : 'NEW GOAL'} title={goal ? goal.title : 'Where is this going?'}
      footer={<Button title={goal ? 'Save goal' : 'Add goal'} kind="accent" disabled={!valid} onPress={save} />}>
      {!goal ? (
        <Segmented label="What kind" value={kind} onPick={setKind}
          options={[{ id: 'weight', label: 'Weight' }, { id: 'count', label: 'A number' }, { id: 'checklist', label: 'Checklist' }]} />
      ) : null}
      {kind === 'weight' ? (
        kgHabits.length === 0 ? (
          <Body size={14} weight="bold" color={colors.mute}>Add a habit that logs kg (the Weight template in Habits) first.</Body>
        ) : (
          <>
            {kgHabits.length > 1 ? (
              <Segmented label="From which habit" value={habitId ?? kgHabits[0].id} onPick={setHabitId} options={kgHabits.map((h) => ({ id: h.id, label: h.name }))} />
            ) : null}
            <Field label="Target weight (kg)" value={target} onChange={setTarget} numeric maxLength={5} placeholder="74" />
          </>
        )
      ) : (
        <Field label="Goal" value={title} onChange={setTitle} maxLength={60} placeholder={kind === 'count' ? 'Guitar: learn 5 full songs' : 'TypeScript basics'} />
      )}
      {kind === 'count' ? <Field label="How many" value={target} onChange={(v) => setTarget(v.replace(/[^0-9]/g, ''))} numeric maxLength={4} placeholder="5" /> : null}
      {kind === 'checklist' ? (
        <Field label="Topics, one per line" value={items} onChange={setItems} placeholder={'Types and interfaces\nFunctions and generics'} multiline />
      ) : null}
      {due ? (
        <>
          <DayStepper label="By when (hold to jump a week)" value={due} min={dayKey()} onChange={setDue} />
          <Pressable onPress={() => setDue(null)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}><Body size={13} weight="heavy" color={colors.primary}>No date</Body></Pressable>
        </>
      ) : (
        <Pressable onPress={() => setDue(addDays(dayKey(), 90))} style={{ minHeight: 44, justifyContent: 'center' }} accessibilityRole="button">
          <Body size={13} weight="heavy" color={colors.primary}>+ Add a date ({`${MONTH_SHORT[parseDay(addDays(dayKey(), 90)).getMonth()]}`}, say)</Body>
        </Pressable>
      )}
      {goal ? <Button title="Delete goal" kind="soft" onPress={() => onDelete(goal)} /> : null}
    </Sheet>
  );
}
function GoalSheet(props: { open: boolean } & Parameters<typeof GoalInner>[0]) {
  return props.open ? <GoalInner {...props} /> : null;
}

const s = StyleSheet.create({
  track: { height: 12, borderRadius: 6, backgroundColor: '#fff', overflow: 'hidden' },
  fill: { height: 12, borderRadius: 6 },
  mini: { width: 44, height: 40, borderRadius: 12, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: colors.ink, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  big: { height: 56, borderRadius: 18 },
});
