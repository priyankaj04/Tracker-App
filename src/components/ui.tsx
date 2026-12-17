// Small building blocks reused on every screen, so the look stays consistent.
import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import { pressHaptic, tapHaptic } from '../lib/effects';
import type { CoachId } from '../lib/types';
import { coaches, colors, fonts } from '../theme';

/** Big retro title text (Lilita One). Use for titles and big numbers only. */
export function Display({ children, size = 28, style }: { children: ReactNode; size?: number; style?: StyleProp<TextStyle> }) {
  // maxFontSizeMultiplier: follows the phone's text size, but stops at 1.2× so big titles don't break the layout.
  return <Text maxFontSizeMultiplier={1.2} style={[{ fontFamily: fonts.display, fontSize: size, lineHeight: size * 1.12, color: colors.ink }, style]}>{children}</Text>;
}

/** Normal text (Nunito). `weight` picks how bold. */
export function Body({ children, size = 15, weight = 'bold', color = colors.ink, style, numberOfLines }: {
  children: ReactNode; size?: number; weight?: 'medium' | 'bold' | 'heavy'; color?: string; style?: StyleProp<TextStyle>; numberOfLines?: number;
}) {
  const family = weight === 'heavy' ? fonts.bodyHeavy : weight === 'medium' ? fonts.bodyMedium : fonts.body;
  // Grows with the phone's text size up to 1.4×; past that, fixed-height buttons and chips would cut the text off.
  return <Text numberOfLines={numberOfLines} maxFontSizeMultiplier={1.4} style={[{ fontFamily: family, fontSize: size, lineHeight: size * 1.38, color }, style]}>{children}</Text>;
}

/** Small uppercase-free label above a title, e.g. "SEASON 3 · EPISODE 47". */
export const Kicker = ({ children, color = colors.primary }: { children: ReactNode; color?: string }) => (
  <Body size={12} weight="heavy" color={color} style={{ letterSpacing: 0.4 }}>{children}</Body>
);

export function Card({ children, bg = colors.card, style }: { children: ReactNode; bg?: string; style?: StyleProp<ViewStyle> }) {
  const outlined = bg === colors.card;
  return <View style={[s.card, { backgroundColor: bg }, outlined && s.outlined, style]}>{children}</View>;
}

type ButtonKind = 'primary' | 'accent' | 'outline' | 'soft';
export function Button({ title, kind = 'primary', onPress, disabled, style, accessibilityLabel, textColor }: {
  title: string; kind?: ButtonKind; onPress?: PressableProps['onPress']; disabled?: boolean; style?: StyleProp<ViewStyle>; accessibilityLabel?: string;
  textColor?: string; // e.g. light text on the dark Settings page
}) {
  const bg = { primary: colors.ink, accent: colors.accent, outline: 'transparent', soft: colors.soft }[kind];
  const fg = textColor ?? (kind === 'primary' ? '#fff' : colors.ink);
  return (
    <PressableScale
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      disabled={disabled}
      onPress={onPress}
      haptic={kind === 'accent' ? 'press' : 'tap'}
      style={[s.button, { backgroundColor: bg, opacity: disabled ? 0.45 : 1 },
        kind === 'outline' && { borderWidth: 2, borderColor: colors.ink }, style]}
    >
      <Body weight="heavy" color={fg}>{title}</Body>
    </PressableScale>
  );
}

/**
 * A Pressable that squishes a little when pressed (springs back on release) and
 * gives a light tap of vibration. Use it for anything that feels like a button or a card.
 */
export function PressableScale({ children, style, haptic = 'tap', scaleTo = 0.96, onPressIn, onPressOut, ...rest }: PressableProps & {
  children: ReactNode; style?: StyleProp<ViewStyle>; haptic?: 'tap' | 'press' | 'none'; scaleTo?: number;
}) {
  const [scale] = useState(() => new Animated.Value(1));
  return (
    <AnimatedPressable
      {...rest}
      style={[style, { transform: [{ scale }] }]}
      onPressIn={(e) => {
        Animated.spring(scale, { toValue: scaleTo, useNativeDriver: true, speed: 40, bounciness: 0 }).start();
        if (haptic === 'tap') tapHaptic(); else if (haptic === 'press') pressHaptic();
        onPressIn?.(e);
      }}
      onPressOut={(e) => {
        Animated.spring(scale, { toValue: 1, useNativeDriver: true, speed: 18, bounciness: 10 }).start();
        onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}
// The Pressable itself animates, so layout styles (flex: 1, width...) still apply to it.
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** Coloured square with the coach's initial, e.g. a butter "J" for Joey. */
export function CoachBadge({ coach, size = 36 }: { coach: CoachId; size?: number }) {
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: coaches[coach].color, alignItems: 'center', justifyContent: 'center' }}>
      <Body weight="heavy" size={size * 0.42}>{coaches[coach].name[0]}</Body>
    </View>
  );
}

export function StatTile({ label, value, sub, bg, children }: { label: string; value: string; sub?: string; bg: string; children?: ReactNode }) {
  return (
    <View style={[s.tile, { backgroundColor: bg }]}>
      <Body size={12} weight="heavy" color={colors.mute}>{label}</Body>
      <Display size={24}>{value}</Display>
      {sub ? <Body size={12} weight="heavy" color={colors.mute}>{sub}</Body> : null}
      {children}
    </View>
  );
}

export function ProgressBar({ value, color = colors.ink, track = colors.bg, height = 8 }: { value: number; color?: string; track?: string; height?: number }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  return (
    <View style={{ height, borderRadius: height / 2, backgroundColor: track, overflow: 'hidden' }}>
      <View style={{ width: `${pct}%`, height, backgroundColor: color, borderRadius: height / 2 }} />
    </View>
  );
}

/**
 * A sticker: a tilted, white-bordered square, as in the mockups.
 * With `uri` it shows the image; without one, the label (an empty slot).
 * `cacheKey` (the sticker id) lets the phone keep the image even when its
 * signed link changes the next day.
 */
export function StickerSlot({ label = 'Your sticker', size = 88, tint = colors.blush, uri, cacheKey, tilt = 5, radius = 22 }: {
  label?: string; size?: number; tint?: string; uri?: string | null; cacheKey?: string; tilt?: number; radius?: number;
}) {
  return (
    <View
      style={[s.sticker, { width: size, height: size, borderRadius: radius, backgroundColor: tint, transform: [{ rotate: `${tilt}deg` }] }, uri ? s.stickerFilled : null]}
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
    >
      {uri ? (
        <Image source={{ uri, cacheKey }} style={s.stickerImage} contentFit="contain" transition={200} cachePolicy="memory-disk" />
      ) : (
        <Body size={size < 80 ? 10 : 11} weight="heavy" color={colors.mute} style={{ textAlign: 'center' }}>{label}</Body>
      )}
    </View>
  );
}

/** A small rounded tag such as MINI or FULL. */
export function Tag({ children, bg = colors.bg }: { children: ReactNode; bg?: string }) {
  return (
    <View style={{ backgroundColor: bg, borderRadius: 99, paddingHorizontal: 9, paddingVertical: 2 }}>
      <Body size={11} weight="heavy">{children}</Body>
    </View>
  );
}

const s = StyleSheet.create({
  card: { borderRadius: 22, padding: 14, gap: 8 },
  outlined: { borderWidth: 1.5, borderColor: colors.line },
  button: { minHeight: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  tile: { flex: 1, borderRadius: 20, padding: 12, gap: 2 },
  sticker: {
    borderRadius: 22, borderWidth: 4, borderColor: '#fff',
    alignItems: 'center', justifyContent: 'center', padding: 6,
    shadowColor: colors.ink, shadowOpacity: 0.18, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 5,
  },
  stickerFilled: { padding: 6, overflow: 'hidden' }, // "contain" + padding: cut-outs sit inside the frame, never cropped
  stickerImage: { width: '100%', height: '100%' },
});
