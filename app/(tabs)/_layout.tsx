// The bottom bar: Home · Plan · (+) · Money · Stats, each icon with a small label under it
// (the mockups had icons only; labels were added in the Dec 2026 polish).
// While a timer runs, a small bar above it shows the time and a Finish button (TimerBar).
// The big orange + in the middle isn't a tab: it opens "Log a habit" (app/log/index.tsx).
// History and Habits are still tab screens (so the bar stays visible on them),
// they just have no button: History opens from Plan, Habits from the avatar on Home.
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Tabs, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import { useTabBar } from '../../src/components/screen';
import { Body, PressableScale } from '../../src/components/ui';
import { formatDuration } from '../../src/lib/time';
import { useApp } from '../../src/state/AppData';
import { TAB_BAR } from '../../src/logic/layout';
import { tapHaptic } from '../../src/lib/effects';
import { colors } from '../../src/theme';

const ICONS: Record<string, { label: string; draw: (c: string) => React.ReactNode }> = {
  index: {
    label: 'Home',
    draw: (c) => <Path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z" stroke={c} />,
  },
  plan: {
    label: 'Plan',
    draw: (c) => <><Rect x={3} y={5} width={18} height={16} rx={3} stroke={c} /><Path d="M3 10h18M8 3v4M16 3v4" stroke={c} /></>,
  },
  money: {
    label: 'Money',
    // A wallet, drawn in the same line style as the other icons.
    draw: (c) => <><Rect x={3} y={6} width={18} height={14} rx={3} stroke={c} /><Path d="M3 10h18M16 15h1.5" stroke={c} /><Path d="M6 6l9-3 1.5 3" stroke={c} /></>,
  },
  stats: {
    label: 'Stats',
    draw: (c) => <Path d="M5 20V11M12 20V5M19 20v-6" stroke={c} />,
  },
};
// History and Habits have no button of their own, so light up the tab they open from.
const OWNER: Record<string, string> = { history: 'plan', habits: 'index' };
const LEFT = ['index', 'plan'];
const RIGHT = ['money', 'stats'];

function MockupTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const { barBottom } = useTabBar();
  const name = state.routes[state.index]?.name ?? '';
  const current = OWNER[name] ?? name;

  const tab = (name: string) => {
    const on = current === name;
    const key = state.routes.find((r) => r.name === name)?.key;
    const color = on ? colors.butter : '#FFFFFF';
    return (
      <Pressable key={name} onPress={() => { if (!key) return; if (!on) tapHaptic(); navigateToTab(key); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
        accessibilityLabel={ICONS[name].label} style={s.tab} hitSlop={6}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          {ICONS[name].draw(color)}
        </Svg>
        <Body size={11} weight="heavy" color={color} style={{ lineHeight: 14 }} numberOfLines={1}>{ICONS[name].label}</Body>
      </Pressable>
    );
  };

  return (
    <>
    <TimerBar />
    <View style={[s.bar, { bottom: barBottom }]} accessibilityRole="tablist">
      {LEFT.map(tab)}
      <PressableScale onPress={() => router.push('/log')} haptic="press" scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Log a habit" style={s.plus}>
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round">
          <Path d="M12 5v14M5 12h14" />
        </Svg>
      </PressableScale>
      {RIGHT.map(tab)}
    </View>
    </>
  );
}

/** "Gym · 12:34 · Finish": shown above the tab bar on every tab while a timer runs. */
function TimerBar() {
  const { timer, habitsById } = useApp();
  const { timerBottom } = useTabBar();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!timer) return;
    const id = setInterval(() => setNow(Date.now()), 1000); // tick once a second
    return () => clearInterval(id);
  }, [timer]);
  const habit = timer ? habitsById[timer.habitId] : undefined;
  if (!timer || !habit) return null;
  const elapsed = Math.max(0, Math.floor((now - timer.startedAt) / 1000));
  const open = () => router.push({ pathname: '/log/[habitId]', params: { habitId: habit.id, mode: 'timer' } });
  return (
    <Pressable onPress={open} accessibilityRole="button" accessibilityLabel={`${habit.name} timer, ${formatDuration(elapsed)}. Open to finish.`}
      style={[s.timer, { bottom: timerBottom }]}>
      <View style={s.dot} />
      <Body size={14} weight="heavy" style={{ flex: 1 }} numberOfLines={1}>{habit.name}</Body>
      <Body size={15} weight="heavy" style={{ fontVariant: ['tabular-nums'] }}>{formatDuration(elapsed)}</Body>
      <View style={s.finish}><Body size={13} weight="heavy" color="#fff">Finish</Body></View>
    </Pressable>
  );
}

export default function TabsLayout() {
  return (
    <Tabs tabBar={(props) => <MockupTabBar {...props} />} screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bg } }}>
      <Tabs.Screen name="index" />
      <Tabs.Screen name="plan" />
      <Tabs.Screen name="money" />
      <Tabs.Screen name="stats" />
      <Tabs.Screen name="history" />
      <Tabs.Screen name="habits" />
    </Tabs>
  );
}

const s = StyleSheet.create({
  bar: {
    position: 'absolute', left: 12, right: 12, height: TAB_BAR.height, backgroundColor: colors.ink, borderRadius: 24,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
  },
  tab: { minWidth: 56, height: 52, alignItems: 'center', justifyContent: 'center', gap: 2 },
  timer: {
    position: 'absolute', left: 20, right: 20, height: 48, borderRadius: 16, backgroundColor: colors.mint,
    flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 14, paddingRight: 6,
  },
  dot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  finish: { height: 36, borderRadius: 12, paddingHorizontal: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  plus: {
    width: 66, height: 66, borderRadius: 33, backgroundColor: colors.accent, marginTop: -30,
    borderWidth: 5, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center',
  },
});
