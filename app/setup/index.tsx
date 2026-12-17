// Setup quiz: six questions, one per screen (mockup: Setup.dc.html).
// It opens by itself until it's finished once (profiles.onboarded), and can
// be re-run from the Habits tab. Answers live in one `answers` object while
// you go; nothing is saved until "Finish setup".
//
// Order (matches the mockup, where wake time is question 3 of 6):
//   1 coaches · 2 sleep · 3 wake · 4 college/work · 5 goals · 6 days a week + priorities
import { router } from 'expo-router';
import { useMemo, useState, type ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useFeedback } from '../../src/components/feedback';
import { Body, Button, CoachBadge, Display } from '../../src/components/ui';
import { WEEKDAY_SHORT, formatMinutes, toMinutes } from '../../src/lib/time';
import type { CoachId } from '../../src/lib/types';
import { quizProblems, quizToSetup, type QuizAnswers } from '../../src/logic/setup';
import { useApp } from '../../src/state/AppData';
import { COACH_IDS, coaches, colors, fonts, onPastel } from '../../src/theme';
import { friendlyError } from '../../src/lib/net';

const STEPS = 6;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Each question: which coach asks it, the title, the coach's line, and the "Up next" hint. */
const QUESTIONS: { coach: CoachId; role: string; title: string; line: string; next: string | null }[] = [
  { coach: 'phoebe', role: 'YOUR CHEER SQUAD', title: 'Who should cheer each habit?',
    line: 'Every habit gets its own coach. Pick whoever makes you want to show up.', next: 'Up next: when you go to sleep and when you wake up.' },
  { coach: 'monica', role: 'YOUR ROUTINE PLANNER', title: 'When do you usually go to sleep?',
    line: 'Nothing gets planned after this. Late-night habits need to fit before it.', next: 'Up next: your wake-up time, weekdays and weekends.' },
  { coach: 'monica', role: 'YOUR ROUTINE PLANNER', title: 'What time do you usually wake up?',
    line: 'I need this to put your morning habits in the right slots. A good plan starts with a good morning.', next: 'Up next: college or work hours, your goals (like target weight), and how many days a week you want each habit.' },
  { coach: 'ross', role: 'YOUR STUDY BUDDY', title: 'College or work hours?',
    line: 'These hours are blocked, so no habit is ever planned on top of a lecture.', next: 'Up next: your goals, then how many days a week for each habit.' },
  { coach: 'joey', role: 'YOUR GYM BUDDY', title: 'What are you working towards?',
    line: 'Write it in your own words. A target weight helps me cheer at the right moment.', next: 'Last one: how many days a week for each habit.' },
  { coach: 'chandler', role: 'YOUR REALITY CHECK', title: 'How many days a week?',
    line: 'Be honest, not heroic. Mark your must-do habits with the star: they never shrink to the mini version.', next: null },
];

const SLEEP_TIMES = ['21:30', '22:00', '22:30', '23:00', '23:30'];
const WAKE_TIMES = ['05:30', '06:00', '06:30', '07:00', '07:30'];
const WEEKEND_TIMES = ['07:00', '08:00', '09:00'];

export default function Setup() {
  const { profile, habits, blocks, addStarterHabits, finishSetup } = useApp();
  const { celebrate, toast } = useFeedback();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // No habits yet? The habit questions (1 and 6) offer the starter cast instead.
  const [adding, setAdding] = useState(false);
  async function addStarters() {
    setAdding(true);
    try { await addStarterHabits(); } catch (e) { setError(friendlyError(e, 'Could not add them. Are you online?')); }
    setAdding(false);
  }
  const starterOffer = habits.length === 0 ? (
    <View style={s.offer}>
      <Body weight="heavy">You don’t have any habits yet</Body>
      <Body size={14}>Add the starter cast: gym, coding, learning, guitar, drawing, journaling and the rest. You can change or remove any of them later.</Body>
      <Button title={adding ? 'Adding…' : 'Add the starter set'} kind="primary" onPress={addStarters} disabled={adding} />
    </View>
  ) : null;

  // Start from what's already saved, so re-running the quiz only changes what you change.
  const initial = useMemo<QuizAnswers>(() => {
    const college = blocks.find((b) => /college|work/i.test(b.label));
    return {
      wakeTime: profile?.wakeTime ?? '06:30',
      weekendWakeTime: profile?.weekendWakeTime ?? '08:00',
      sleepTime: profile?.sleepTime ?? '23:30',
      work: college
        ? { label: college.label, startTime: college.startTime, endTime: college.endTime, weekdays: college.weekdays }
        : { label: 'College', startTime: '09:00', endTime: '16:30', weekdays: [1, 2, 3, 4, 5] },
      goals: profile?.goals ?? '',
      targetWeight: profile?.targetWeight ?? null,
      habits: Object.fromEntries(habits.map((h) => [h.id, { daysPerWeek: h.daysPerWeek, coach: h.coach, priority: h.priority }])),
    };
  }, [profile, habits, blocks]);
  const [answers, setAnswers] = useState<QuizAnswers | null>(null);
  // Until you change something, show what's saved. Habits added during the quiz
  // (the starter set) get their saved values too.
  const a = answers ? { ...answers, habits: { ...initial.habits, ...answers.habits } } : initial;
  const update = (patch: Partial<QuizAnswers>) => setAnswers({ ...a, ...patch });
  const setHabit = (id: string, patch: Partial<QuizAnswers['habits'][string]>) =>
    update({ habits: { ...a.habits, [id]: { ...a.habits[id], ...patch } } });

  const q = QUESTIONS[step - 1];

  async function next() {
    setError(null);
    if (step < STEPS) return setStep(step + 1);
    const problem = quizProblems(a);
    if (problem) return setError(problem);
    if (!profile) return setError('Still loading your profile. Try again in a moment.');
    setSaving(true);
    try {
      await finishSetup(quizToSetup(a, profile, habits, blocks));
      celebrate('cheer');
      toast('All set. Episode 1 starts now.');
      router.replace('/');
    } catch (e) {
      setError(friendlyError(e, 'Could not save. Are you online?'));
    } finally {
      setSaving(false);
    }
  }

  function back() {
    setError(null);
    if (step > 1) setStep(step - 1);
    else if (profile?.onboarded) router.back(); // re-running: step 1's back arrow closes the quiz
  }

  return (
    <SafeAreaView style={s.safe}>
      <View style={s.top}>
        <Pressable onPress={back} disabled={step === 1 && !profile?.onboarded} accessibilityRole="button"
          accessibilityLabel={step === 1 ? 'Close setup' : 'Previous question'} style={[s.back, step === 1 && !profile?.onboarded && { opacity: 0.4 }]}>
          <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
            <Path d="M15 5l-7 7 7 7" />
          </Svg>
        </Pressable>
        <View style={s.progress} accessibilityRole="progressbar" accessibilityValue={{ min: 1, max: STEPS, now: step }}>
          {Array.from({ length: STEPS }, (_, i) => <View key={i} style={[s.seg, { backgroundColor: i < step ? colors.primary : colors.border }]} />)}
        </View>
        <Body size={13} weight="heavy" color={colors.mute}>{step} of {STEPS}</Body>
      </View>

      {/* Pushes the questions and the Next button up above the keyboard while typing. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView contentContainerStyle={s.pad} keyboardShouldPersistTaps="handled">
        <View style={[s.ask, { backgroundColor: coaches[q.coach].color }]}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={s.avatar}><Body size={20} weight="heavy">{coaches[q.coach].name[0]}</Body></View>
            <Body size={13} weight="heavy" color={onPastel.lilac}>{coaches[q.coach].name.toUpperCase()} · {q.role}</Body>
          </View>
          <Display size={30}>{q.title}</Display>
          <Body size={14} color="#3B3152">{q.line}</Body>
        </View>

        {step === 1 || step === 6 ? starterOffer : null}

        {step === 1 ? habits.map((h) => (
          <View key={h.id} style={s.habitRow}>
            <Body weight="heavy">{h.name}</Body>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {COACH_IDS.map((c) => {
                const on = a.habits[h.id]?.coach === c;
                return (
                  <Pressable key={c} onPress={() => setHabit(h.id, { coach: c })} accessibilityRole="radio"
                    accessibilityState={{ checked: on }} accessibilityLabel={`${coaches[c].name} for ${h.name}`}
                    style={[s.coachPick, on && { borderColor: colors.ink }]}>
                    <CoachBadge coach={c} size={36} />
                  </Pressable>
                );
              })}
            </View>
          </View>
        )) : null}

        {step === 2 ? <Section title="Bedtime"><TimeChoice options={SLEEP_TIMES} value={a.sleepTime} onPick={(v) => update({ sleepTime: v })} /></Section> : null}

        {step === 3 ? (
          <>
            <Section title="Weekdays"><TimeChoice options={WAKE_TIMES} value={a.wakeTime} onPick={(v) => update({ wakeTime: v })} /></Section>
            <Section title="Weekends"><TimeChoice options={WEEKEND_TIMES} value={a.weekendWakeTime ?? ''} onPick={(v) => update({ weekendWakeTime: v })} other={false} /></Section>
          </>
        ) : null}

        {step === 4 ? <WorkQuestion work={a.work} onChange={(work) => update({ work })} /> : null}

        {step === 5 ? (
          <>
            <Section title="Your goals">
              <TextInput style={[s.input, { minHeight: 96, textAlignVertical: 'top', paddingTop: 12 }]} multiline maxLength={500}
                value={a.goals} onChangeText={(goals) => update({ goals })} accessibilityLabel="Your goals"
                placeholder="Get stronger, finish my side project, play one full song" placeholderTextColor={colors.mute} />
            </Section>
            <Section title="Target weight (optional)">
              <TextInput style={s.input} keyboardType="decimal-pad" accessibilityLabel="Target weight in kg"
                value={a.targetWeight === null ? '' : String(a.targetWeight)} placeholder="kg" placeholderTextColor={colors.mute}
                onChangeText={(v) => { const n = Number(v.replace(/[^0-9.]/g, '')); update({ targetWeight: v.trim() && n > 0 ? n : null }); }} />
            </Section>
          </>
        ) : null}

        {step === 6 ? habits.map((h) => {
          const pick = a.habits[h.id];
          if (!pick) return null;
          return (
            <View key={h.id} style={[s.habitRow, { flexDirection: 'row', alignItems: 'center' }]}>
              <Pressable onPress={() => setHabit(h.id, { priority: !pick.priority })} accessibilityRole="checkbox"
                accessibilityState={{ checked: pick.priority }} accessibilityLabel={`${h.name} is a priority`} style={s.star}>
                <Svg width={24} height={24} viewBox="0 0 24 24" fill={pick.priority ? colors.accent : 'none'} stroke={pick.priority ? colors.accent : colors.mute} strokeWidth={2} strokeLinejoin="round">
                  <Path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1-4.4-4.3 6.1-.9z" />
                </Svg>
              </Pressable>
              <Body weight="heavy" style={{ flex: 1 }}>{h.name}</Body>
              <Stepper value={pick.daysPerWeek} onChange={(d) => setHabit(h.id, { daysPerWeek: d })} label={h.name} />
            </View>
          );
        }) : null}

        {q.next ? <View style={s.hint}><Body size={13} weight="heavy">{q.next}</Body></View> : null}
        {error ? <Body size={13} color={colors.primary}>{error}</Body> : null}
      </ScrollView>

      <View style={s.bottom}>
        <Button title={step === STEPS ? (saving ? 'Saving…' : 'Finish setup') : 'Next question'} kind="accent" onPress={next} disabled={saving} style={{ minHeight: 56, borderRadius: 18 }} />
        {step < STEPS ? (
          <Pressable onPress={() => setStep(step + 1)} accessibilityRole="button" style={s.skip}>
            <Body size={14} weight="heavy" color={colors.primary}>Skip for now</Body>
          </Pressable>
        ) : null}
      </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <View style={{ gap: 10 }}><Body size={14} weight="heavy">{title}</Body>{children}</View>;
}

/** Three-across time buttons, plus "Other…" for typing any time. */
function TimeChoice({ options, value, onPick, other = true }: { options: string[]; value: string; onPick: (v: string) => void; other?: boolean }) {
  const custom = !options.includes(value);
  const [typing, setTyping] = useState(other && custom);
  const [text, setText] = useState(custom ? value : '');
  return (
    <View style={{ gap: 8 }}>
      <View style={s.grid3}>
        {options.map((t) => {
          const on = !typing && value === t;
          return (
            <Pressable key={t} onPress={() => { setTyping(false); onPick(t); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[s.time, on && s.timeOn]}>
              <Body weight="heavy" color={on ? '#fff' : colors.ink}>{formatMinutes(toMinutes(t))}</Body>
            </Pressable>
          );
        })}
        {other ? (
          <Pressable onPress={() => setTyping(true)} accessibilityRole="radio" accessibilityState={{ checked: typing }} style={[s.time, typing && s.timeOn]}>
            <Body weight="heavy" color={typing ? '#fff' : colors.ink}>Other…</Body>
          </Pressable>
        ) : null}
      </View>
      {typing ? (
        <TextInput style={s.input} value={text} placeholder="24-hour, like 06:45" placeholderTextColor={colors.mute} accessibilityLabel="Type a time"
          onChangeText={(v) => { setText(v); if (TIME.test(v)) onPick(v); }} />
      ) : null}
    </View>
  );
}

function WorkQuestion({ work, onChange }: { work: QuizAnswers['work']; onChange: (w: QuizAnswers['work']) => void }) {
  const kind = work ? (/work/i.test(work.label) ? 'Work' : 'College') : 'Neither';
  const base = work ?? { label: 'College', startTime: '09:00', endTime: '16:30', weekdays: [1, 2, 3, 4, 5] };
  return (
    <View style={{ gap: 14 }}>
      <View style={s.grid3}>
        {(['College', 'Work', 'Neither'] as const).map((k) => (
          <Pressable key={k} onPress={() => onChange(k === 'Neither' ? null : { ...base, label: k })} accessibilityRole="radio"
            accessibilityState={{ checked: kind === k }} style={[s.time, kind === k && s.timeOn]}>
            <Body weight="heavy" color={kind === k ? '#fff' : colors.ink}>{k}</Body>
          </Pressable>
        ))}
      </View>
      {work ? (
        <>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View style={{ flex: 1, gap: 6 }}><Body size={14} weight="heavy">Starts</Body>
              <TextInput style={s.input} value={work.startTime} onChangeText={(v) => onChange({ ...work, startTime: v.trim() })} accessibilityLabel="Starts at" placeholder="09:00" placeholderTextColor={colors.mute} /></View>
            <View style={{ flex: 1, gap: 6 }}><Body size={14} weight="heavy">Ends</Body>
              <TextInput style={s.input} value={work.endTime} onChangeText={(v) => onChange({ ...work, endTime: v.trim() })} accessibilityLabel="Ends at" placeholder="16:30" placeholderTextColor={colors.mute} /></View>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {WEEKDAY_SHORT.map((d, i) => {
              const on = work.weekdays.includes(i);
              return (
                <Pressable key={d} onPress={() => onChange({ ...work, weekdays: on ? work.weekdays.filter((x) => x !== i) : [...work.weekdays, i] })}
                  accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[s.day, on && s.timeOn]}>
                  <Body size={13} weight="heavy" color={on ? '#fff' : colors.ink}>{d}</Body>
                </Pressable>
              );
            })}
          </View>
        </>
      ) : <Body size={14} color={colors.mute}>No problem. Every waking hour is open for habits.</Body>}
    </View>
  );
}

function Stepper({ value, onChange, label }: { value: number; onChange: (v: number) => void; label: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }} accessibilityLabel={`${label}: ${value} days a week`}>
      <Pressable onPress={() => onChange(Math.max(1, value - 1))} accessibilityRole="button" accessibilityLabel={`Fewer days for ${label}`} style={s.stepBtn}>
        <Body weight="heavy" size={18}>−</Body>
      </Pressable>
      <Display size={22} style={{ width: 28, textAlign: 'center' }}>{value}</Display>
      <Pressable onPress={() => onChange(Math.min(7, value + 1))} accessibilityRole="button" accessibilityLabel={`More days for ${label}`} style={s.stepBtn}>
        <Body weight="heavy" size={18}>+</Body>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  top: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 20, paddingTop: 8 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  progress: { flex: 1, flexDirection: 'row', gap: 5 },
  seg: { flex: 1, height: 8, borderRadius: 4 },
  pad: { padding: 20, gap: 14 },
  ask: { borderRadius: 28, paddingHorizontal: 18, paddingVertical: 16, gap: 10 },
  avatar: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  grid3: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  time: { width: '31.5%', height: 48, borderRadius: 14, borderWidth: 2, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  timeOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  day: { minWidth: 46, height: 44, borderRadius: 12, borderWidth: 2, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  input: { minHeight: 48, borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: '#fff' },
  offer: { gap: 8, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, padding: 14 },
  hint: { backgroundColor: colors.butter, borderRadius: 18, paddingHorizontal: 14, paddingVertical: 12 },
  habitRow: { gap: 8, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, padding: 10 },
  coachPick: { borderRadius: 14, borderWidth: 2.5, borderColor: 'transparent', padding: 2, minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  star: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  stepBtn: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  bottom: { paddingHorizontal: 20, paddingBottom: 18, gap: 4 },
  skip: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
});
