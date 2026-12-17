// Log a habit: Tap done · Amount · Timer (mockup 2).
// The route is /log/<habitId>?mode=timer; [habitId] in the file name makes it a parameter.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Circle, Path } from 'react-native-svg';
import { useFeedback } from '../../src/components/feedback';
import { Body, Button, Card, CoachBadge, Display, Kicker } from '../../src/components/ui';
import { formatDuration } from '../../src/lib/time';
import type { LogType } from '../../src/lib/types';
import { currentStreak } from '../../src/logic/streaks';
import { useApp } from '../../src/state/AppData';
import { coaches, colors, fonts, pickCheer } from '../../src/theme';

const CHIPS: Record<string, number[]> = { min: [15, 30, 45, 60, 90], reps: [10, 20, 30, 50, 100] };

/** Quick-pick amounts: fixed ones for minutes and reps, otherwise half, the goal, and a bit more. */
function chipsFor(unit: string, goal: number | null): number[] {
  if (CHIPS[unit]) return CHIPS[unit];
  if (!goal || goal <= 0) return [];
  const round = (n: number) => (goal >= 20 ? Math.round(n / 5) * 5 : Math.round(n * 10) / 10);
  return [...new Set([round(goal / 2), goal, round(goal * 1.5), round(goal * 2)])].filter((n) => n > 0);
}

/** The timer ring: a track, and an arc that fills as you get closer to the goal. */
function TimerRing({ fraction, done, children }: { fraction: number; done: boolean; children: React.ReactNode }) {
  const size = 230; const stroke = 18; const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={colors.mint} strokeWidth={stroke} fill="none" />
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={done ? '#3FA67A' : colors.accent} strokeWidth={stroke} fill="none" strokeLinecap="round"
          strokeDasharray={`${c} ${c}`} strokeDashoffset={c * (1 - Math.min(1, fraction))} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
      </Svg>
      {children}
    </View>
  );
}

export default function LogScreen() {
  const { habitId, mode } = useLocalSearchParams<{ habitId: string; mode?: string }>();
  const { habitsById, logs, logHabit, timer, startTimer, stopTimer, todayItems } = useApp();
  const habit = habitsById[habitId];
  // Did this morning's check-in switch this habit to its mini version?
  const plannedMini = !!todayItems.find((i) => i.habitId === habitId)?.mini;

  const timerRunningHere = timer?.habitId === habitId;
  const [tab, setTab] = useState<LogType>(mode === 'timer' || timerRunningHere ? 'timer' : habit?.logType ?? 'tap');
  const [amount, setAmount] = useState<string>(habit?.goalAmount ? String(habit.goalAmount) : '');
  const [note, setNote] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [cheer, setCheer] = useState<string | null>(null);
  const { celebrate, toast } = useFeedback();

  // Tick once a second while a timer runs. Elapsed time = now − startedAt,
  // so it's correct even if the app was closed in between.
  useEffect(() => {
    if (!timerRunningHere) return;
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, [timerRunningHere]);

  // A little chime the moment the timer passes your goal (once).
  const goalSecs = habit ? (habit.goalAmount ?? habit.durationMin) * 60 : 0;
  const reached = timerRunningHere && goalSecs > 0 && now - timer!.startedAt >= goalSecs * 1000;
  const chimed = useRef(false);
  useEffect(() => {
    if (reached && !chimed.current) { chimed.current = true; celebrate('pop'); toast('Goal time reached. Finish whenever you like.'); }
  }, [reached, celebrate, toast]);

  if (!habit) {
    return (
      <SafeAreaView style={s.safe}><View style={s.pad}><Body>This habit no longer exists.</Body><Button title="Back" onPress={() => router.back()} /></View></SafeAreaView>
    );
  }

  const coach = coaches[habit.coach];
  const streak = currentStreak(logs, habit.id);
  const elapsed = timerRunningHere ? Math.floor((now - timer!.startedAt) / 1000) : 0;
  const goalSec = (habit.goalAmount ?? habit.durationMin) * 60;
  const otherTimer = timer && !timerRunningHere ? habitsById[timer.habitId] : null;

  async function finish(payload: { amount?: number | null; durationSec?: number | null; source?: 'manual' | 'timer'; mini?: boolean }) {
    const entry = await logHabit({ habitId: habit.id, note, ...payload });
    setCheer(`${pickCheer(habit.coach)}  +${entry.cups} cups`);
    setTimeout(() => router.back(), 1400);
  }

  async function finishTimer() {
    const t = await stopTimer();
    if (!t) return;
    const sec = Math.round((Date.now() - t.startedAt) / 1000);
    await finish({ durationSec: sec, amount: Math.max(1, Math.round(sec / 60)), source: 'timer' });
  }

  return (
    <SafeAreaView style={[s.safe, { backgroundColor: coach.color }]}>
      <View style={s.head}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" style={s.back}>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.8} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
        </Pressable>
        <View style={{ flex: 1 }}>
          <Kicker color={colors.ink}>LOGGING</Kicker>
          <Display size={28}>{habit.name}</Display>
        </View>
        <View style={s.pill}><Body size={13} weight="heavy">{streak}-day streak</Body></View>
      </View>

      {/* Keeps the note box and the Log button above the keyboard. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
      <ScrollView style={s.sheet} contentContainerStyle={{ padding: 20, gap: 16 }} keyboardShouldPersistTaps="handled">
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <CoachBadge coach={habit.coach} size={40} />
          <View style={s.bubble}><Body size={14}><Body size={14} weight="heavy">{coach.name}:</Body> {cheer ?? coach.nudge}</Body></View>
        </View>

        <View style={s.tabs} accessibilityRole="tablist">
          {(['tap', 'amount', 'timer'] as LogType[]).map((t) => (
            <Pressable key={t} onPress={() => setTab(t)} accessibilityRole="tab" accessibilityState={{ selected: tab === t }}
              style={[s.tab, tab === t && { backgroundColor: colors.ink }]}>
              <Body size={14} weight="heavy" color={tab === t ? '#fff' : colors.mute}>{t === 'tap' ? 'Tap done' : t === 'amount' ? 'Amount' : 'Timer'}</Body>
            </Pressable>
          ))}
        </View>

        {tab === 'tap' ? (
          <Card bg={colors.soft}><Body>One tap and it&apos;s logged.</Body></Card>
        ) : null}

        {tab === 'amount' ? (
          <View style={{ gap: 10 }}>
            {chipsFor(habit.unit, habit.goalAmount).length ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
                {chipsFor(habit.unit, habit.goalAmount).map((v) => (
                  <Pressable key={v} onPress={() => setAmount(String(v))} accessibilityRole="button" accessibilityState={{ selected: amount === String(v) }}
                    style={[s.chip, amount === String(v) && { backgroundColor: colors.butter, borderColor: colors.butter }]}>
                    <Body weight="heavy">{v}</Body>
                  </Pressable>
                ))}
              </View>
            ) : null}
            <TextInput style={s.input} value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder={`Amount in ${habit.unit}`} placeholderTextColor={colors.mute} accessibilityLabel={`Amount in ${habit.unit}`} />
          </View>
        ) : null}

        {tab === 'timer' ? (
          <View style={{ alignItems: 'center', gap: 12 }}>
            <TimerRing fraction={goalSec ? elapsed / goalSec : 0} done={elapsed >= goalSec}>
              <Display size={50}>{formatDuration(elapsed)}</Display>
              <Body size={13} color={colors.mute}>{elapsed >= goalSec ? 'Goal reached. Keep going or finish.' : `of ${Math.round(goalSec / 60)} min goal`}</Body>
            </TimerRing>
            {otherTimer ? <Body size={13} color={colors.primary}>{otherTimer.name}&apos;s timer is running. Finish it first.</Body> : null}
          </View>
        ) : null}

        {habit.miniVersion ? (
          <View style={[s.mini, plannedMini && s.miniPlanned]}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <Body weight="heavy" style={{ flex: 1 }}>{plannedMini ? 'Today’s plan: the mini version' : 'Low on energy? The mini version counts'}</Body>
              <View style={s.miniTag}><Body size={11} weight="heavy">MINI</Body></View>
            </View>
            <Body size={14}>{habit.miniVersion}</Body>
            <Body size={12} color={colors.mute}>Earns 1 cup and keeps your streak going.</Body>
            <Button title="Did the mini version" kind={plannedMini ? 'accent' : 'outline'} disabled={!!cheer}
              onPress={() => finish({ amount: null, mini: true })} />
          </View>
        ) : null}

        <TextInput style={s.input} value={note} onChangeText={setNote} maxLength={280} placeholder="Note (optional): what did you work on?" placeholderTextColor={colors.mute} accessibilityLabel="Note" />

        {tab === 'tap' ? <Button title="Log it" kind={plannedMini ? 'primary' : 'accent'} onPress={() => finish({ amount: habit.unit === 'min' ? habit.durationMin : null })} disabled={!!cheer} /> : null}
        {tab === 'amount' ? <Button title="Log it" kind={plannedMini ? 'primary' : 'accent'} onPress={() => finish({ amount: Number(amount) })} disabled={!!cheer || !(Number(amount) > 0)} /> : null}
        {tab === 'timer' ? (
          timerRunningHere
            ? <Button title="Finish & log" kind={plannedMini ? 'primary' : 'accent'} onPress={finishTimer} disabled={!!cheer} />
            : <Button title="Start timer" kind="primary" onPress={() => startTimer(habit.id)} disabled={!!otherTimer} />
        ) : null}
        <Body size={12} color={colors.mute} style={{ textAlign: 'center' }}>First log of the day +2 cups · streak +1 · timer +1</Body>
      </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  pad: { padding: 20, gap: 12 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 20, paddingBottom: 14 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  pill: { backgroundColor: colors.bg, borderRadius: 99, paddingHorizontal: 12, paddingVertical: 5 },
  sheet: { flex: 1, backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32 },
  bubble: { flex: 1, backgroundColor: colors.soft, borderRadius: 18, borderTopLeftRadius: 4, paddingHorizontal: 14, paddingVertical: 10 },
  tabs: { flexDirection: 'row', backgroundColor: colors.soft, borderRadius: 16, padding: 4, gap: 4 },
  tab: { flex: 1, minHeight: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { minWidth: 56, minHeight: 44, borderRadius: 12, borderWidth: 2, borderColor: colors.line, alignItems: 'center', justifyContent: 'center' },
  input: { minHeight: 48, borderWidth: 1.5, borderColor: colors.line, borderRadius: 14, paddingHorizontal: 14, fontFamily: fonts.body, fontSize: 16, color: colors.ink, backgroundColor: '#fff' },
  mini: { gap: 6, borderRadius: 18, padding: 14, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line },
  miniPlanned: { backgroundColor: colors.butter, borderColor: colors.butter },
  miniTag: { backgroundColor: colors.bg, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2 },
});
