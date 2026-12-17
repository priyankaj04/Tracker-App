// Confetti: paper bits in the app's pastels that burst up from the bottom middle,
// spin, and drift down. Built with React Native's Animated (no extra library);
// every piece runs on the native thread (useNativeDriver), so it stays smooth.
// Shown by celebrate() in feedback.tsx. `size` = how many pieces.
import { useEffect, useState } from 'react';
import { Animated, Dimensions, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../theme';

const PALETTE = [colors.accent, colors.lilac, colors.mint, colors.butter, colors.blue, colors.blush, '#B9A5EC', '#F2CD4A'];

interface Piece { x: number; peak: number; drift: number; spin: number; delay: number; color: string; w: number; h: number; round: boolean }

function makePieces(count: number): Piece[] {
  const { width, height } = Dimensions.get('window');
  return Array.from({ length: count }, (_, i) => ({
    x: width / 2 + (Math.random() - 0.5) * 60,
    peak: height * (0.35 + Math.random() * 0.45),                 // how high it flies
    drift: (Math.random() - 0.5) * width * 1.1,                    // how far sideways
    spin: (Math.random() < 0.5 ? -1 : 1) * (360 + Math.random() * 720),
    delay: Math.random() * 120,
    color: PALETTE[i % PALETTE.length],
    w: 7 + Math.random() * 6,
    h: 10 + Math.random() * 8,
    round: Math.random() < 0.25,
  }));
}

export function Confetti({ size, onDone }: { size: number; onDone: () => void }) {
  const [pieces] = useState(() => makePieces(size));
  const [progress] = useState(() => pieces.map(() => new Animated.Value(0)));
  const { height } = Dimensions.get('window');

  useEffect(() => {
    const runs = progress.map((p, i) => Animated.timing(p, {
      toValue: 1, duration: 1500 + Math.random() * 500, delay: pieces[i].delay,
      easing: Easing.linear, useNativeDriver: true,
    }));
    Animated.parallel(runs).start(() => onDone());
  }, [progress, pieces, onDone]);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      {pieces.map((p, i) => {
        const t = progress[i];
        // Up fast, then fall: a simple throw curve sampled at a few points.
        const translateY = t.interpolate({ inputRange: [0, 0.3, 0.55, 1], outputRange: [0, -p.peak, -p.peak * 0.85, height * 0.15] });
        const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [0, p.drift] });
        const rotate = t.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${p.spin}deg`] });
        const opacity = t.interpolate({ inputRange: [0, 0.8, 1], outputRange: [1, 1, 0] });
        return (
          <Animated.View key={i} style={{
            position: 'absolute', left: p.x, bottom: 40, width: p.w, height: p.round ? p.w : p.h,
            borderRadius: p.round ? p.w / 2 : 2, backgroundColor: p.color, opacity,
            transform: [{ translateX }, { translateY }, { rotate }],
          }} />
        );
      })}
    </View>
  );
}
