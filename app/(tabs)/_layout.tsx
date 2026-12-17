// The bottom bar, exactly as in the mockups: Home · Plan · (+) · Money · Stats, icons only.
// The big orange + in the middle isn't a tab: it opens "Log a habit" (app/log/index.tsx).
// History and Habits are still tab screens (so the bar stays visible on them),
// they just have no button: History opens from Plan, Habits from the avatar on Home.
import type { BottomTabBarProps } from 'expo-router/tabs';
import { Tabs, router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path, Rect } from 'react-native-svg';
import { PressableScale } from '../../src/components/ui';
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
const LEFT = ['index', 'plan'];
const RIGHT = ['money', 'stats'];

function MockupTabBar({ state, navigateToTab }: BottomTabBarProps) {
  const insets = useSafeAreaInsets();
  const current = state.routes[state.index]?.name;

  const tab = (name: string) => {
    const on = current === name;
    const key = state.routes.find((r) => r.name === name)?.key;
    const color = on ? colors.butter : '#FFFFFF';
    return (
      <Pressable key={name} onPress={() => { if (!key) return; if (!on) tapHaptic(); navigateToTab(key); }} accessibilityRole="tab" accessibilityState={{ selected: on }}
        accessibilityLabel={ICONS[name].label} style={s.tab} hitSlop={6}>
        <Svg width={24} height={24} viewBox="0 0 24 24" fill="none" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
          {ICONS[name].draw(color)}
        </Svg>
      </Pressable>
    );
  };

  return (
    <View style={[s.bar, { bottom: 14 + insets.bottom }]} accessibilityRole="tablist">
      {LEFT.map(tab)}
      <PressableScale onPress={() => router.push('/log')} haptic="press" scaleTo={0.9} accessibilityRole="button" accessibilityLabel="Log a habit" style={s.plus}>
        <Svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round">
          <Path d="M12 5v14M5 12h14" />
        </Svg>
      </PressableScale>
      {RIGHT.map(tab)}
    </View>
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
    position: 'absolute', left: 12, right: 12, height: 66, backgroundColor: colors.ink, borderRadius: 24,
    flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around',
  },
  tab: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  plus: {
    width: 66, height: 66, borderRadius: 33, backgroundColor: colors.accent, marginTop: -30,
    borderWidth: 5, borderColor: colors.bg, alignItems: 'center', justifyContent: 'center',
  },
});
