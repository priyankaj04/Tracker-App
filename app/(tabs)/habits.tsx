// Habits: your cast. Tap a habit to edit it in a dialog; "+ Add a habit" opens the same dialog empty.
// Everything else that used to live here (your times, fixed times, mini versions,
// stickers, sign out) moved to Settings: the gear at the top right.
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { Sheet, useFeedback, useEdited } from '../../src/components/feedback';
import { CoachPicker, Field, NumberStepper, Segmented, Switch, TimeStepper, toHHMM } from '../../src/components/inputs';
import { Body, Button, CoachBadge, Display, Kicker } from '../../src/components/ui';
import { formatMinutes, toMinutes } from '../../src/lib/time';
import type { CoachId, Habit, LogType } from '../../src/lib/types';
import { tapHaptic } from '../../src/lib/effects';
import { useApp } from '../../src/state/AppData';
import { coaches, colors } from '../../src/theme';
import { friendlyError } from '../../src/lib/net';
import { TabSpacer } from '../../src/components/screen';

type Draft = Omit<Habit, 'id'> & { id?: string };
const EMPTY: Draft = { name: '', logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 3, coach: 'rachel', preferredTime: null, durationMin: 30, miniVersion: null, sortOrder: 99, priority: false };

const LOG_TYPES: { id: LogType; label: string }[] = [{ id: 'tap', label: 'Tap' }, { id: 'amount', label: 'Amount' }, { id: 'timer', label: 'Timer' }];

export default function Habits() {
  const { habits, saveHabits, archiveHabit, replanToday, todayPlan } = useApp();
  const { toast, confirm } = useFeedback();
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const replanTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const draftEdited = useEdited(draft, draft !== null); // unsaved changes in the habit dialog

  // After a change, today's plan is rebuilt so the change shows up on the Plan tab.
  // If you moved things by hand today, ask first: rebuilding would undo those moves.
  async function fitIntoToday(next: Habit[]) {
    if (todayPlan?.source === 'user') {
      const ok = await confirm({
        title: 'Update today’s plan?',
        message: 'You moved things by hand today. Updating fits this change in but resets those moves.',
        confirmLabel: 'Update plan', cancelLabel: 'Keep my moves',
      });
      if (!ok) return false;
    }
    await replanToday(next);
    return true;
  }

  async function save() {
    if (!draft) return;
    const name = draft.name.trim();
    if (!name) return toast('Give it a name first.');
    setSaving(true);
    try {
      // Saved on the phone at once and sent through the outbox, so this works offline too.
      const [saved] = await saveHabits([{ ...draft, name }]);
      const next = draft.id ? habits.map((h) => (h.id === saved.id ? saved : h)) : [...habits, saved];
      setDraft(null);
      const replanned = await fitIntoToday(next);
      toast(draft.id ? `${name} updated${replanned ? ' · plan refreshed' : ''}` : `${name} joined the cast`);
    } catch (e) {
      toast(friendlyError(e, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  }

  async function remove(h: Draft & { id: string }) {
    const ok = await confirm({
      title: `Remove ${h.name}?`,
      message: 'It leaves your plan. Old logs, streaks and cups stay in your history.',
      confirmLabel: 'Remove', destructive: true,
    });
    if (!ok) return;
    try {
      await archiveHabit({ ...h });
      const next = habits.filter((x) => x.id !== h.id);
      setDraft(null);
      await fitIntoToday(next);
      toast(`${h.name} removed`);
    } catch (e) {
      toast(friendlyError(e, 'Could not remove.'));
    }
  }

  // Quick ±15 straight from the list: the easiest way to move a habit's usual time.
  // A second after the last tap, today's plan follows (unless you moved things by hand on the Plan tab).
  async function nudge(h: Habit, delta: number) {
    const base = h.preferredTime ? toMinutes(h.preferredTime) : 7 * 60;
    const updated = { ...h, preferredTime: toHHMM(Math.max(0, Math.min(23 * 60 + 45, base + delta))) };
    const next = habits.map((x) => (x.id === h.id ? updated : x));
    tapHaptic();
    await saveHabits([updated]); // shows at once; the outbox sends it when online
    if (replanTimer.current) clearTimeout(replanTimer.current);
    replanTimer.current = setTimeout(() => {
      if (todayPlan?.source === 'user') return toast(`${h.name} moved · Plan tab keeps your hand-made moves`);
      void replanToday(next).then(() => toast(`${h.name} moved to ${formatMinutes(toMinutes(updated.preferredTime))} · plan updated`));
    }, 1000);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Kicker>THE CAST</Kicker>
            <Display size={30}>Your habits</Display>
          </View>
          <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="Settings" style={s.gear}>
            <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
              <Circle cx={12} cy={12} r={3} />
              <Path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </Svg>
          </Pressable>
        </View>
        <Body size={13} color={colors.mute}>Tap a habit to edit it. Use − and + to move its usual time.</Body>

        {habits.length === 0 ? (
          <View style={[s.item, { backgroundColor: colors.soft, borderColor: colors.soft }]}>
            <Body size={14}>No habits yet. Add your first one below.</Body>
          </View>
        ) : null}

        {habits.map((h) => (
          <View key={h.id} style={[s.item, { borderLeftColor: coaches[h.coach].color }]}>
            <Pressable onPress={() => setDraft({ ...h })} accessibilityRole="button" accessibilityLabel={`Edit ${h.name}`} style={s.itemMain}>
              <CoachBadge coach={h.coach} />
              <View style={{ flex: 1 }}>
                <Body weight="heavy" numberOfLines={1}>{h.name}{h.priority ? ' ★' : ''}</Body>
                <Body size={12} color={colors.mute} numberOfLines={1}>
                  {h.logType === 'tap' ? 'Tap' : h.logType === 'timer' ? 'Timer' : `${h.goalAmount ?? ''} ${h.unit}`.trim()} · {h.daysPerWeek}×/week · {h.durationMin} min
                </Body>
              </View>
            </Pressable>
            <View style={s.timeRow}>
              <Pressable onPress={() => router.push({ pathname: '/habit/[habitId]', params: { habitId: h.id } })} style={[s.nudge, { marginRight: 'auto' }]}
                accessibilityRole="button" accessibilityLabel={`See ${h.name} progress`}>
                {/* Three bars: "see progress" */}
                <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round"><Path d="M6 20V13M12 20V5M18 20v-9" /></Svg>
              </Pressable>
              <Pressable onPress={() => nudge(h, -15)} style={s.nudge} accessibilityRole="button" accessibilityLabel={`${h.name} 15 minutes earlier`}>
                <Body weight="heavy">−</Body>
              </Pressable>
              <Body size={13} weight="heavy" style={{ minWidth: 78, textAlign: 'center' }}>
                {h.preferredTime ? formatMinutes(toMinutes(h.preferredTime)) : 'Any time'}
              </Body>
              <Pressable onPress={() => nudge(h, 15)} style={s.nudge} accessibilityRole="button" accessibilityLabel={`${h.name} 15 minutes later`}>
                <Body weight="heavy">+</Body>
              </Pressable>
            </View>
          </View>
        ))}

        <Button title="+ Add a tracker" kind="accent" onPress={() => setDraft({ ...EMPTY, sortOrder: habits.length })} />
        <TabSpacer />
      </ScrollView>

      <Sheet
        tall
        dirty={draftEdited}
        visible={draft !== null}
        onClose={() => setDraft(null)}
        kicker={draft?.id ? 'CAST MEMBER' : 'NEW CAST MEMBER'}
        title={draft?.id ? `Edit ${draft.name || 'tracker'}` : 'Add a tracker'}
        footer={draft ? (
          <View style={{ gap: 8 }}>
            <Button title={saving ? 'Saving…' : draft.id ? 'Save changes' : `Add ${draft.name.trim() || 'it'} to the cast`} kind="accent" onPress={save} disabled={saving} style={{ height: 56, borderRadius: 18 }} />
            {draft.id ? <Button title="Remove from the cast" kind="soft" onPress={() => remove(draft as Draft & { id: string })} /> : null}
          </View>
        ) : null}
      >
        {draft ? <HabitForm draft={draft} set={(patch) => setDraft({ ...draft, ...patch })} /> : null}
      </Sheet>
    </SafeAreaView>
  );
}

// Quick-start templates (mockup 9's top grid). "Custom" starts empty.
const TEMPLATES: { n: string; bg: string; d: Partial<Draft> }[] = [
  { n: 'Reading', bg: '#F8D0DC', d: { name: 'Reading', logType: 'amount', unit: 'pages', goalAmount: 20, daysPerWeek: 5, coach: 'ross', durationMin: 30, miniVersion: '5 pages' } },
  { n: 'Meditation', bg: '#C8EEDC', d: { name: 'Meditation', logType: 'timer', unit: 'min', goalAmount: 10, daysPerWeek: 7, coach: 'phoebe', durationMin: 10, miniVersion: '3 slow breaths' } },
  { n: 'Water', bg: '#CFE3FA', d: { name: 'Water', logType: 'amount', unit: 'glasses', goalAmount: 8, daysPerWeek: 7, coach: 'monica', durationMin: 5, miniVersion: null } },
  { n: 'Sleep', bg: '#D9CCF5', d: { name: 'Sleep on time', logType: 'tap', unit: 'times', goalAmount: null, daysPerWeek: 7, coach: 'monica', durationMin: 5, miniVersion: null } },
  { n: 'Spanish', bg: '#FFD9C2', d: { name: 'Spanish', logType: 'timer', unit: 'min', goalAmount: 15, daysPerWeek: 5, coach: 'ross', durationMin: 15, miniVersion: '5 flashcards' } },
  { n: 'Money', bg: '#FFEBA8', d: { name: 'Money check', logType: 'tap', unit: 'times', goalAmount: null, daysPerWeek: 7, coach: 'rachel', durationMin: 5, miniVersion: null } },
  { n: 'Steps', bg: '#FFEBA8', d: { name: 'Steps', logType: 'amount', unit: 'steps', goalAmount: 8000, daysPerWeek: 7, coach: 'joey', durationMin: 30, miniVersion: '2,000 steps' } },
];

// "<Coach> coaches it: ..." under the coach picker. Our own lines.
const COACH_WHY: Record<CoachId, string> = {
  monica: 'routines and tidy habits are her thing.',
  rachel: 'new skills, style and treating yourself.',
  phoebe: 'calm, creative, good-vibes habits.',
  joey: 'anything with muscles (or snacks after).',
  chandler: 'focus work, code and deadlines.',
  ross: 'reading and learning count as science.',
};

/** The dialog's fields, laid out like the "Add a tracker" mockup (9). */
function HabitForm({ draft, set }: { draft: Draft; set: (patch: Partial<Draft>) => void }) {
  const num = (v: string) => (v.trim() === '' ? null : Number(v.replace(/[^0-9.]/g, '')) || null);
  const picked = TEMPLATES.find((t) => t.d.name === draft.name)?.n ?? (draft.name ? 'Custom' : null);
  return (
    <>
      {!draft.id ? (
        <View style={s.templates}>
          {TEMPLATES.map((t) => {
            const on = picked === t.n;
            return (
              <Pressable key={t.n} onPress={() => set(t.d)} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={[s.template, { backgroundColor: on ? t.bg : colors.soft, borderColor: on ? colors.ink : 'transparent' }]}>
                <Body size={12} weight="heavy" style={{ textAlign: 'center' }}>{t.n}</Body>
              </Pressable>
            );
          })}
          <Pressable onPress={() => set({ ...EMPTY, name: '' })} accessibilityRole="radio" accessibilityState={{ checked: picked === 'Custom' }}
            style={[s.template, s.custom, picked === 'Custom' && { borderColor: colors.ink, borderStyle: 'solid' }]}>
            <Body size={12} weight="heavy">Custom</Body>
          </Pressable>
        </View>
      ) : null}
      <View style={s.formCard}>
        <Field label="Name" value={draft.name} onChange={(v) => set({ name: v })} placeholder="Reading" maxLength={40} />
        <Segmented<LogType> label="How you log it" options={LOG_TYPES} value={draft.logType}
          onPick={(v) => set({ logType: v, unit: v === 'timer' ? 'min' : v === 'tap' ? 'times' : draft.unit === 'min' || draft.unit === 'times' ? 'pages' : draft.unit })} />
        <View style={{ flexDirection: 'row', gap: 10 }}>
          {draft.logType === 'tap' ? (
            <NumberStepper label="Minutes in plan" value={draft.durationMin} onChange={(v) => set({ durationMin: v })} min={5} max={240} step={5} />
          ) : draft.logType === 'timer' ? (
            <NumberStepper label="Goal each time" value={draft.durationMin} onChange={(v) => set({ durationMin: v, goalAmount: v })} min={5} max={240} step={5} suffix="min" />
          ) : (
            <Field label="Goal each time" value={draft.goalAmount?.toString() ?? ''} onChange={(v) => set({ goalAmount: num(v) })} numeric placeholder="20" />
          )}
          <NumberStepper label="Days a week" value={draft.daysPerWeek} onChange={(v) => set({ daysPerWeek: v })} min={1} max={7} />
        </View>
        {draft.logType === 'amount' ? (
          <View style={{ flexDirection: 'row', gap: 10 }}>
            <Field label="Unit" value={draft.unit} onChange={(v) => set({ unit: v })} placeholder="pages, kg, km" maxLength={12} />
            <NumberStepper label="Minutes in plan" value={draft.durationMin} onChange={(v) => set({ durationMin: v })} min={5} max={240} step={5} />
          </View>
        ) : null}
        <View style={{ gap: 6 }}>
          <CoachPicker value={draft.coach} onPick={(c) => set({ coach: c })} />
          <Body size={12} weight="heavy" color={colors.mute}>{coaches[draft.coach].name} coaches it: {COACH_WHY[draft.coach]}</Body>
        </View>
        <View style={s.remind}>
          <TimeStepper label="Remind me" value={draft.preferredTime} onChange={(v) => set({ preferredTime: v })} autoLabel="Auto: best free slot" />
        </View>
        <Field label="Mini version (low-energy days)" value={draft.miniVersion ?? ''} onChange={(v) => set({ miniVersion: v || null })} placeholder="5 minutes" maxLength={60} />
        <Pressable onPress={() => set({ priority: !draft.priority })} accessibilityRole="switch" accessibilityState={{ checked: draft.priority }} style={s.switchRow}>
          <View style={{ flex: 1 }}>
            <Body size={13} weight="heavy">Priority ★</Body>
            <Body size={12} color={colors.mute}>Never switched to the mini version.</Body>
          </View>
          <Switch on={draft.priority} />
        </Pressable>
      </View>
    </>
  );
}

const s = StyleSheet.create({
  pad: { padding: 20, gap: 10 },
  gear: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  item: { backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, borderLeftWidth: 6, borderRadius: 18, padding: 10, gap: 8 },
  itemMain: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  timeRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 6 },
  nudge: { width: 48, height: 44, borderRadius: 12, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, backgroundColor: colors.soft, borderRadius: 14, paddingHorizontal: 12 },
  templates: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  template: { width: '22.8%', height: 58, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: 4 },
  custom: { backgroundColor: colors.bg, borderColor: '#B9AFC6', borderStyle: 'dashed' },
  formCard: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 22, padding: 14, gap: 12 },
  remind: { backgroundColor: colors.soft, borderRadius: 14, paddingVertical: 8, paddingHorizontal: 12 },
});
