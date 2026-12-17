// Feedback the whole app shares:
//   - toast(message)   a small pill that slides up after something is saved, then fades
//   - confirm({...})   a dialog that asks before anything destructive or costly; resolves true/false
//   - <Sheet>          a bottom-sheet dialog for short forms (edit a habit, add a fixed time)
//   - celebrate(kind)  sound + vibration (+ confetti for the big ones) when something good happens
//   - toast(msg, { undo }) adds an Undo button to the pill for a few seconds
//
// Why a provider? Toasts and dialogs must draw ABOVE every screen, so they live
// once at the root (app/_layout.tsx) and screens reach them with useFeedback().
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { colors } from '../theme';
import { play, successHaptic, tapHaptic } from '../lib/effects';
import { Confetti } from './confetti';
import { Body, Button, Display } from './ui';

interface ConfirmOptions {
  title: string;
  message?: string;
  confirmLabel?: string; // default "OK"
  cancelLabel?: string;  // default "Cancel"
  destructive?: boolean; // red-ish confirm button for removing things
}

/**
 * done    a habit logged          (ding + buzz + small confetti)
 * cheer   all done / badge / goal (chime + confetti)
 * coin    café purchase, savings  (coin + small confetti)
 * streak  streak milestone        (whoosh + big confetti)
 * pop     small things: undo, a switch
 */
export type Celebration = 'done' | 'cheer' | 'coin' | 'streak' | 'pop';

interface FeedbackValue {
  toast: (message: string, options?: { undo?: () => void }) => void;
  confirm: (options: ConfirmOptions) => Promise<boolean>;
  celebrate: (kind: Celebration) => void;
}

const FeedbackContext = createContext<FeedbackValue | null>(null);

export function FeedbackProvider({ children }: { children: ReactNode }) {
  const insets = useSafeAreaInsets();
  const [message, setMessage] = useState<string | null>(null);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const [burst, setBurst] = useState<{ id: number; size: number } | null>(null);
  const [anim] = useState(() => new Animated.Value(0)); // 0 = hidden, 1 = shown (made once)
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [dialog, setDialog] = useState<ConfirmOptions | null>(null);
  // The promise's "resolve" is kept here until a dialog button is pressed.
  const answer = useRef<((ok: boolean) => void) | null>(null);

  const hide = useCallback(() => {
    Animated.timing(anim, { toValue: 0, duration: 220, useNativeDriver: true }).start(() => { setMessage(null); setUndo(null); });
  }, [anim]);

  const toast = useCallback((text: string, options?: { undo?: () => void }) => {
    setMessage(text);
    // A function in state must be wrapped, or React would call it as an updater.
    setUndo(() => options?.undo ?? null);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    anim.setValue(0);
    Animated.spring(anim, { toValue: 1, useNativeDriver: true, friction: 7, tension: 80 }).start();
    hideTimer.current = setTimeout(hide, options?.undo ? 4500 : 2200); // longer when there's an Undo to reach
  }, [anim, hide]);

  const celebrate = useCallback((kind: Celebration) => {
    play(kind);
    if (kind === 'pop') { tapHaptic(); return; }
    successHaptic();
    const size = kind === 'streak' ? 90 : kind === 'cheer' ? 70 : kind === 'coin' ? 36 : 28; // done: a small burst for every completed habit
    if (size) setBurst({ id: Date.now(), size });
  }, []);
  const endBurst = useCallback(() => setBurst(null), []);

  useEffect(() => () => { if (hideTimer.current) clearTimeout(hideTimer.current); }, []);

  const confirm = useCallback((options: ConfirmOptions) => new Promise<boolean>((resolve) => {
    answer.current = resolve;
    setDialog(options);
  }), []);

  function close(ok: boolean) {
    answer.current?.(ok);
    answer.current = null;
    setDialog(null);
  }

  return (
    <FeedbackContext.Provider value={{ toast, confirm, celebrate }}>
      {children}

      {burst ? <Confetti key={burst.id} size={burst.size} onDone={endBurst} /> : null}

      {message ? (
        <Animated.View
          pointerEvents="box-none"
          accessibilityLiveRegion="polite"
          style={[s.toast, { bottom: insets.bottom + 96, opacity: anim, transform: [
            { translateY: anim.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) },
            { scale: anim.interpolate({ inputRange: [0, 1], outputRange: [0.9, 1] }) },
          ] }]}
        >
          <View style={s.tick}><Svg width={14} height={14} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={3.2} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L19 7" /></Svg></View>
          <Body size={14} weight="heavy" color="#fff" style={{ flexShrink: 1 }}>{message}</Body>
          {undo ? (
            <Pressable onPress={() => { const fn = undo; if (hideTimer.current) clearTimeout(hideTimer.current); hide(); play('pop'); tapHaptic(); fn(); }}
              accessibilityRole="button" accessibilityLabel="Undo" hitSlop={10} style={s.undo}>
              <Body size={13} weight="heavy" color={colors.butter}>Undo</Body>
            </Pressable>
          ) : null}
        </Animated.View>
      ) : null}

      <Modal visible={dialog !== null} transparent animationType="fade" onRequestClose={() => close(false)} statusBarTranslucent>
        <View style={s.backdrop}>
          <View style={s.dialog} accessibilityRole="alert">
            <Display size={22}>{dialog?.title}</Display>
            {dialog?.message ? <Body size={14} color={colors.mute}>{dialog.message}</Body> : null}
            <View style={{ flexDirection: 'row', gap: 8, marginTop: 6 }}>
              <Button title={dialog?.cancelLabel ?? 'Cancel'} kind="outline" style={{ flex: 1 }} onPress={() => close(false)} />
              <Button title={dialog?.confirmLabel ?? 'OK'} kind="accent" style={[{ flex: 1 }, dialog?.destructive ? s.danger : null]} onPress={() => close(true)} />
            </View>
          </View>
        </View>
      </Modal>
    </FeedbackContext.Provider>
  );
}

/** In any screen: const { toast, confirm } = useFeedback(); */
export function useFeedback(): FeedbackValue {
  const ctx = useContext(FeedbackContext);
  if (!ctx) throw new Error('useFeedback must be used inside <FeedbackProvider>');
  return ctx;
}

/**
 * A bottom sheet: slides up over the screen with a dimmed backdrop.
 * Tap the backdrop or the ✕ (or Android back) to close.
 */
export function Sheet({ visible, onClose, title, kicker, children, footer, tall }: {
  visible: boolean; onClose: () => void; title: string; kicker?: string; children: ReactNode; footer?: ReactNode;
  tall?: boolean; // fill almost the whole screen (big forms like "Add a tracker")
}) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.sheetBackdrop} onPress={onClose} accessibilityLabel="Close" accessibilityRole="button" />
        <View style={[s.sheet, tall && { height: '94%' }, { paddingBottom: insets.bottom + 14 }]}>
          <View style={s.grabber} />
          {/* Close on the left, then kicker + title: the header from the mockups. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={s.close}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
            </Pressable>
            <View style={{ flex: 1 }}>
              {kicker ? <Body size={12} weight="heavy" color={colors.primary}>{kicker}</Body> : null}
              <Display size={28} style={{ lineHeight: 30 }}>{title}</Display>
            </View>
          </View>
          <ScrollView style={tall ? { flex: 1 } : undefined} contentContainerStyle={{ gap: 12, paddingVertical: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const s = StyleSheet.create({
  toast: {
    position: 'absolute', alignSelf: 'center', maxWidth: '88%', flexDirection: 'row', alignItems: 'center', gap: 10,
    backgroundColor: colors.ink, borderRadius: 99, paddingVertical: 10, paddingLeft: 10, paddingRight: 18,
    shadowColor: colors.ink, shadowOpacity: 0.25, shadowRadius: 12, shadowOffset: { width: 0, height: 6 }, elevation: 8,
  },
  undo: { minHeight: 32, justifyContent: 'center', paddingLeft: 6, marginLeft: 2, borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.25)' },
  tick: { width: 24, height: 24, borderRadius: 12, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(43,35,64,0.45)', alignItems: 'center', justifyContent: 'center', padding: 24 },
  dialog: { width: '100%', maxWidth: 380, backgroundColor: colors.bg, borderRadius: 26, padding: 20, gap: 8 },
  danger: { backgroundColor: '#F2A08A' },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(43,35,64,0.45)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 10 },
  close: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
});
