// The big orange + in the bottom bar opens this: a bottom dialog listing today's
// lineup (rows styled like Home's "Today's lineup"), then every other habit.
// Tap one to open its log screen (app/log/[habitId].tsx, mockup 2).
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { Body, CoachBadge, Display, Kicker } from '../../src/components/ui';
import { dayKey, formatMinutes } from '../../src/lib/time';
import type { Habit } from '../../src/lib/types';
import { useApp } from '../../src/state/AppData';
import { colors } from '../../src/theme';

export default function LogPicker() {
  const insets = useSafeAreaInsets();
  const { habits, habitsById, todayItems, logs } = useApp();
  const today = dayKey();
  const done = new Set(logs.filter((l) => l.logDate === today).map((l) => l.habitId));
  const planned = todayItems.filter((i) => habitsById[i.habitId]);
  const plannedIds = new Set(planned.map((i) => i.habitId));
  const others = habits.filter((h) => !plannedIds.has(h.id));

  const open = (h: Habit) => router.replace({ pathname: '/log/[habitId]', params: { habitId: h.id } });

  const row = (h: Habit, sub: string) => {
    const isDone = done.has(h.id);
    return (
      <Pressable key={h.id} onPress={() => open(h)} style={s.row} accessibilityRole="button" accessibilityLabel={`Log ${h.name}`}>
        <CoachBadge coach={h.coach} />
        <View style={{ flex: 1 }}>
          <Body size={15} weight="heavy" color={isDone ? '#8A8099' : colors.ink}>{h.name}</Body>
          <Body size={12} color={colors.mute}>{isDone ? 'Logged today · log again' : sub}</Body>
        </View>
        <View style={[s.go, isDone && { backgroundColor: colors.primary }]}>
          {isDone ? <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L19 7" /></Svg> : <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round"><Path d="M12 5v14M5 12h14" /></Svg>}
        </View>
      </Pressable>
    );
  };

  return (
    <View style={{ flex: 1 }}>
      <Pressable style={s.backdrop} onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Close" />
      <View style={[s.sheet, { paddingBottom: insets.bottom + 18 }]}>
        <View style={s.grabber} />
        <Kicker>QUICK LOG</Kicker>
        <Display size={26}>Log a habit</Display>
        <ScrollView contentContainerStyle={{ gap: 8, paddingTop: 10 }}>
          {planned.length ? <Body size={13} weight="heavy" color={colors.mute}>Today’s lineup</Body> : null}
          {planned.map((i) => row(habitsById[i.habitId], `${formatMinutes(i.start)} · ${i.duration} min`))}
          {others.length ? <Body size={13} weight="heavy" color={colors.mute} style={{ marginTop: 6 }}>Not planned today</Body> : null}
          {others.map((h) => row(h, 'Bonus log'))}
          {habits.length === 0 ? <Body size={14}>No habits yet. Add one from Habits (tap your initial on Home).</Body> : null}
        </ScrollView>
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(43,35,64,0.45)' },
  sheet: { maxHeight: '75%', backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, paddingVertical: 9, paddingLeft: 12, paddingRight: 10 },
  go: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
});
