// The app's mark (a mug with a tick, a flame rising from it) and the short
// animated intro that plays after the phone's own splash screen.
//
// The phone's splash (assets/splash-icon.png, made from the same drawing) shows
// the mark at 200 px on cream. The intro starts with the exact same picture, so
// the hand-over is invisible: then the flame flickers up, the mug bounces, the
// title slides in, and the whole thing fades away. About 1.6 s; tap to skip.
import { useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import Svg, { G, Path } from 'react-native-svg';
import { colors, fonts } from '../theme';
import { prefersReducedMotion } from '../lib/effects';

const VIEWBOX = '-43 -51 300 300'; // same framing as the splash image

function Mug() {
  return (
    <G>
      <Path d="M46 92h108v44c0 22-18 40-40 40H86c-22 0-40-18-40-40z" fill="#C9B8F0" stroke={colors.ink} strokeWidth={6} strokeLinejoin="round" />
      <Path d="M154 104h8a16 16 0 0 1 0 32h-10" fill="none" stroke={colors.ink} strokeWidth={6} strokeLinecap="round" />
      <Path d="M46 92h108" stroke={colors.ink} strokeWidth={6} strokeLinecap="round" />
      <Path d="M78 132l14 14 30-30" fill="none" stroke={colors.ink} strokeWidth={9} strokeLinecap="round" strokeLinejoin="round" />
    </G>
  );
}

function FlameMark() {
  return (
    <G>
      <Path d="M100 22c5 14 20 20 20 40a20 20 0 0 1-40 0c0-9 4.5-14.5 9.5-18.5.8 7.5 4.5 11 7.5 11C95 46 95 35 100 22z" fill={colors.accent} stroke={colors.ink} strokeWidth={5} strokeLinejoin="round" />
      <Path d="M100 52c2.4 6.5 9 10 9 18a9 9 0 0 1-18 0c0-4.5 2-7 4.5-9 .4 3.4 2 5 3.4 5-.9-5-.9-9.3 1.1-14z" fill="#F2CD4A" />
    </G>
  );
}

/** The still mark, for headers or empty states. */
export function Logo({ size = 64 }: { size?: number }) {
  return <Svg width={size} height={size} viewBox={VIEWBOX}><Mug /><FlameMark /></Svg>;
}

export function Intro({ onDone }: { onDone: () => void }) {
  const SIZE = 200;
  const [flame] = useState(() => new Animated.Value(0));
  const [bounce] = useState(() => new Animated.Value(0));
  const [title] = useState(() => new Animated.Value(0));
  const [fade] = useState(() => new Animated.Value(1));

  useEffect(() => {
    if (prefersReducedMotion()) { onDone(); return; } // "remove animations" is on: skip the intro
    const run = Animated.sequence([
      Animated.parallel([
        Animated.sequence([
          Animated.timing(flame, { toValue: 1, duration: 260, easing: Easing.out(Easing.back(3)), useNativeDriver: true }),
          Animated.timing(flame, { toValue: 0.6, duration: 160, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
          Animated.timing(flame, { toValue: 1, duration: 160, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        ]),
        Animated.sequence([
          Animated.timing(bounce, { toValue: 1, duration: 150, useNativeDriver: true }),
          Animated.spring(bounce, { toValue: 0, friction: 4, tension: 160, useNativeDriver: true }),
        ]),
        Animated.timing(title, { toValue: 1, duration: 420, delay: 180, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      ]),
      Animated.delay(420),
      Animated.timing(fade, { toValue: 0, duration: 280, useNativeDriver: true }),
    ]);
    run.start(({ finished }) => { if (finished) onDone(); });
    return () => run.stop();
  }, [flame, bounce, title, fade, onDone]);

  const mugScale = bounce.interpolate({ inputRange: [0, 1], outputRange: [1, 0.92] });
  const flameScale = flame.interpolate({ inputRange: [0, 1], outputRange: [1, 1.22] });
  const flameLift = flame.interpolate({ inputRange: [0, 1], outputRange: [0, -10] });

  return (
    <Animated.View style={[StyleSheet.absoluteFill, s.wrap, { opacity: fade }]}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onDone} accessibilityRole="button" accessibilityLabel="Skip intro" />
      <View pointerEvents="none" style={{ width: SIZE, height: SIZE }}>
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ scale: mugScale }] }]}>
          <Svg width={SIZE} height={SIZE} viewBox={VIEWBOX}><Mug /></Svg>
        </Animated.View>
        {/* The flame grows from its base (just above the mug), not from its middle. */}
        <Animated.View style={[StyleSheet.absoluteFill, { transform: [{ translateY: flameLift }, { translateY: -SIZE * 0.1 }, { scale: flameScale }, { translateY: SIZE * 0.1 }] }]}>
          <Svg width={SIZE} height={SIZE} viewBox={VIEWBOX}><FlameMark /></Svg>
        </Animated.View>
      </View>
      {/* Placed absolutely, so the mark stays exactly where the phone's splash drew it. */}
      <Animated.View pointerEvents="none" style={[s.titleBox, { marginTop: SIZE * 0.42, opacity: title, transform: [{ translateY: title.interpolate({ inputRange: [0, 1], outputRange: [16, 0] }) }] }]}>
        <Animated.Text style={s.kicker}>THE ONE WHERE</Animated.Text>
        <Animated.Text style={s.title}>I Show Up</Animated.Text>
      </Animated.View>
    </Animated.View>
  );
}

const s = StyleSheet.create({
  wrap: { backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center', zIndex: 100 },
  titleBox: { position: 'absolute', top: '50%', left: 0, right: 0, alignItems: 'center' },
  kicker: { fontFamily: fonts.bodyHeavy, fontSize: 13, letterSpacing: 2, color: colors.accent, marginTop: 4 },
  title: { fontFamily: fonts.display, fontSize: 40, color: colors.ink, lineHeight: 46 },
});
