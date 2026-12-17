// Pieces shared by the Phase 3 screens, matching the mockups:
//   BackHeader  44 px back square + purple kicker + Lilita title (boards 12, 14-16, 18)
//   Panel       rounded 22 px card, pastel or white with a line border, "Title ... right" head
//   Screen      cream page that scrolls, with room for the tab bar at the bottom
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { tabBarLayout } from '../logic/layout';
import { useApp } from '../state/AppData';
import { colors } from '../theme';
import { Body, Display } from './ui';

export function Screen({ children, bg = colors.bg, refreshControl }: { children: ReactNode; bg?: string; refreshControl?: React.ReactElement }) {
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad} refreshControl={refreshControl as never}>
        {children}
        <View style={{ height: 40 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * Where the floating tab bar is on this phone (it moves up when the phone has its own bottom bar),
 * plus room for the "timer running" bar when a timer is on. Use only in signed-in tab screens.
 */
export function useTabBar() {
  const { timer } = useApp();
  return tabBarLayout(useSafeAreaInsets().bottom, timer !== null);
}

/** Empty space at the end of a tab screen, so the last card never hides behind the tab bar. */
export function TabSpacer({ extra = 0 }: { extra?: number }) {
  return <View style={{ height: useTabBar().contentBottom + extra }} />;
}

export function BackIcon({ color = colors.ink }: { color?: string }) {
  return (
    <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M15 5l-7 7 7 7" />
    </Svg>
  );
}

export function BackHeader({ kicker, title, right, onBack }: { kicker: string; title: string; right?: ReactNode; onBack?: () => void }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <Pressable onPress={onBack ?? (() => (router.canGoBack() ? router.back() : router.replace('/')))}
        accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
        <BackIcon />
      </Pressable>
      <View style={{ flex: 1 }}>
        <Body size={12} weight="heavy" color={colors.primary}>{kicker}</Body>
        <Display size={28} style={{ lineHeight: 30 }}>{title}</Display>
      </View>
      {right}
    </View>
  );
}

export function Panel({ title, right, bg = '#fff', children, style, onRightPress }: {
  title?: string; right?: string; bg?: string; children?: ReactNode; style?: StyleProp<ViewStyle>; onRightPress?: () => void;
}) {
  const white = bg === '#fff';
  return (
    <View style={[s.panel, { backgroundColor: bg }, white && s.line, style]}>
      {title ? (
        <View style={s.head}>
          <Display size={18} style={{ flex: 1 }}>{title}</Display>
          {right ? (
            onRightPress ? (
              <Pressable onPress={onRightPress} hitSlop={12} accessibilityRole="button" accessibilityLabel={right} style={{ minHeight: 44, justifyContent: 'center' }}>
                <Body size={12} weight="heavy" color={colors.primary}>{right}</Body>
              </Pressable>
            ) : <Body size={12} weight="heavy" color={colors.mute}>{right}</Body>
          ) : null}
        </View>
      ) : null}
      {children}
    </View>
  );
}

/** Round check box (board 15 checklist, board 12 confirm buttons). */
export function CheckIcon({ color = '#fff', size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
      <Path d="M5 12l5 5L19 7" />
    </Svg>
  );
}

export function PlusIcon({ color = colors.ink, size = 16 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth={2.8} strokeLinecap="round">
      <Path d="M12 5v14M5 12h14" />
    </Svg>
  );
}

export const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  panel: { borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  line: { borderWidth: 1.5, borderColor: colors.line },
  head: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: 8 },
});
