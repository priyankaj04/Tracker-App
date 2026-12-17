// The streak flame on Home: it flickers, and grows with your streak.
//   0 days     a small grey ember
//   1-6 days   an orange flame that sways
//   7+ days    bigger, with a yellow core
//   14+ days   sparks float up from it
// Animated with React Native's Animated on the native thread.
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';
import { prefersReducedMotion } from '../lib/effects';

const OUTER = 'M12 2c1 4 5 5.5 5 11a5 5 0 0 1-10 0c0-2.5 1.2-4 2.5-5 .2 2 1.2 3 2 3C11 8 11 5 12 2z';
const INNER = 'M12 10c.6 2 2.6 3 2.6 5.6a2.6 2.6 0 0 1-5.2 0c0-1.3.6-2 1.3-2.6.1 1 .6 1.5 1 1.5-.3-1.6-.3-3 .3-4.5z';

function loop(v: Animated.Value, to: number, ms: number) {
  return Animated.loop(Animated.sequence([
    Animated.timing(v, { toValue: to, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
    Animated.timing(v, { toValue: 0, duration: ms, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
  ]));
}

export function Flame({ streak, size = 34 }: { streak: number; size?: number }) {
  const [sway] = useState(() => new Animated.Value(0));
  const [lick] = useState(() => new Animated.Value(0));
  const [sparks] = useState(() => [0, 1, 2].map(() => new Animated.Value(0)));
  const lit = streak > 0;
  const big = streak >= 7;
  const sparky = streak >= 14;

  useEffect(() => {
    if (!lit || prefersReducedMotion()) return; // a still flame when "remove animations" is on
    const a = loop(sway, 1, 520);
    const b = loop(lick, 1, 340);
    a.start(); b.start();
    const s = sparky ? Animated.loop(Animated.stagger(420, sparks.map((v) => Animated.sequence([
      Animated.timing(v, { toValue: 1, duration: 1100, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
    ])))) : null;
    s?.start();
    return () => { a.stop(); b.stop(); s?.stop(); };
  }, [lit, sparky, sway, lick, sparks]);

  const scale = big ? 1.12 : 1;
  const rotate = sway.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] });
  const scaleY = lick.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] });
  const scaleX = lick.interpolate({ inputRange: [0, 1], outputRange: [1, 0.95] });

  return (
    <View style={{ width: size * 1.3, height: size * 1.3, alignItems: 'center', justifyContent: 'flex-end' }}
      accessible accessibilityLabel={lit ? `Streak flame, ${streak} days` : 'No streak yet'}>
      {sparky ? sparks.map((v, i) => (
        <Animated.View key={i} style={[s.spark, {
          left: size * (0.35 + i * 0.2),
          backgroundColor: i === 1 ? '#F2CD4A' : colors.accent,
          opacity: v.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 0] }),
          transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.9] }) },
            { translateX: v.interpolate({ inputRange: [0, 1], outputRange: [0, (i - 1) * 6] }) }],
        }]} />
      )) : null}
      <Animated.View style={{ transform: [{ translateY: size * 0.04 }, { rotate }, { scaleY }, { scaleX }, { scale }] }}>
        <Svg width={size} height={size} viewBox="0 0 24 24">
          <Path d={OUTER} fill={lit ? colors.accent : '#D8CFC2'} stroke={lit ? '#C25A2F' : '#B9AFC6'} strokeWidth={1.4} strokeLinejoin="round" />
          {big ? <Path d={INNER} fill="#F2CD4A" /> : null}
        </Svg>
      </Animated.View>
    </View>
  );
}

const s = StyleSheet.create({
  spark: { position: 'absolute', bottom: '45%', width: 4, height: 4, borderRadius: 2 },
});
