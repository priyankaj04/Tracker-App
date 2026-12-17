// Small motion helpers.
//   PopIn     grows from nothing with a little bounce when it first appears (done ticks, badges)
//   FadeUp    slides up and fades in, with an optional delay (cards on a screen, one after another)
//   GrowBar   a progress bar that fills from 0 to its value
//   CountUp   a number that counts up to its value (cups, streaks)
import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Easing, Text, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';

export function PopIn({ children, delay = 0 }: { children: ReactNode; delay?: number }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.spring(v, { toValue: 1, delay, useNativeDriver: true, friction: 5, tension: 140 }).start();
  }, [v, delay]);
  return <Animated.View style={{ transform: [{ scale: v }], opacity: v }}>{children}</Animated.View>;
}

export function FadeUp({ children, delay = 0, style }: { children: ReactNode; delay?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(v, { toValue: 1, delay, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  }, [v, delay]);
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** Fills to `value` (0..1). Width can't use the native driver, so this one runs in JS: keep it to a few bars. */
export function GrowBar({ value, color, track, height = 8, radius, style }: { value: number; color: string; track: string; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const [v] = useState(() => new Animated.Value(0));
  const clamped = Math.max(0, Math.min(1, value));
  useEffect(() => {
    Animated.timing(v, { toValue: clamped, duration: 700, easing: Easing.out(Easing.cubic), useNativeDriver: false }).start();
  }, [v, clamped]);
  const r = radius ?? height / 2;
  return (
    <Animated.View style={[{ height, borderRadius: r, backgroundColor: track, overflow: 'hidden' }, style]}>
      <Animated.View style={{ height, borderRadius: r, backgroundColor: color, width: v.interpolate({ inputRange: [0, 1], outputRange: ['0%', '100%'] }) }} />
    </Animated.View>
  );
}

/** Counts from the last shown value up (or down) to `value`. */
export function CountUp({ value, style, format = (n) => n.toLocaleString('en-IN') }: { value: number; style?: StyleProp<TextStyle>; format?: (n: number) => string }) {
  const [shown, setShown] = useState(value);
  useEffect(() => {
    if (shown === value) return;
    const from = shown;
    const start = Date.now();
    const id = setInterval(() => {
      const t = Math.min(1, (Date.now() - start) / 600);
      const eased = 1 - (1 - t) ** 3;
      setShown(Math.round(from + (value - from) * eased));
      if (t === 1) clearInterval(id);
    }, 30);
    return () => clearInterval(id);
    // Only re-run when the target changes; `shown` is where it starts from.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);
  return <Text style={style}>{format(shown)}</Text>;
}
