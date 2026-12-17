// Feedback the whole app shares:
//   - toast(message)   a small pill that slides up after something is saved, then fades
//   - confirm({...})   a dialog that asks before anything destructive or costly; resolves true/false
//   - <Sheet>          a bottom-sheet dialog for short forms (edit a habit, add a fixed time)
//   - celebrate(kind)  sound + vibration (+ confetti for the big ones) when something good happens
//   - toast(msg, { undo }) adds an Undo button to the pill for a few seconds
//
// Why a provider? Toasts and dialogs must draw ABOVE every screen, so they live
// once at the root (app/_layout.tsx) and screens reach them with useFeedback().
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { Animated, KeyboardAvoidingView, Modal, PanResponder, Platform, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { tabBarLayout } from '../logic/layout';
import { colors } from '../theme';
import { play, prefersReducedMotion, successHaptic, tapHaptic } from '../lib/effects';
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
    if (size && !prefersReducedMotion()) setBurst({ id: Date.now(), size }); // no confetti when the phone says "remove animations"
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
          style={[s.toast, { bottom: tabBarLayout(insets.bottom).barTop + 16, opacity: anim, transform: [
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
 * True once a form's value differs from what it was when the sheet opened.
 * Pass it to <Sheet dirty={...}> so closing asks before throwing the changes away.
 * (Setting state while rendering is React's own way to reset something when a prop changes.)
 */
export function useEdited<T>(value: T, open = true): boolean {
  const json = JSON.stringify(value);
  const [snap, setSnap] = useState(() => ({ open, start: json }));
  if (snap.open !== open) setSnap({ open, start: json }); // just opened (or closed): this is the new starting point
  return open && snap.open === open && json !== snap.start;
}

/**
 * A bottom sheet: slides up over the screen with a dimmed backdrop.
 * Close it with the ✕, a tap on the backdrop, Android back, or by swiping the top down.
 * With `dirty`, closing first asks "Discard changes?" so nothing typed is lost by accident.
 */
export function Sheet({ visible, onClose, title, kicker, children, footer, tall, dirty }: {
  visible: boolean; onClose: () => void; title: string; kicker?: string; children: ReactNode; footer?: ReactNode;
  tall?: boolean;  // fill almost the whole screen (big forms like "Add a tracker")
  dirty?: boolean; // the form has unsaved changes
}) {
  const insets = useSafeAreaInsets();
  const { confirm } = useFeedback();
  const [drag] = useState(() => new Animated.Value(0)); // how far the sheet is pulled down, in px

  const requestClose = useCallback(async () => {
    if (dirty) {
      const ok = await confirm({ title: 'Discard changes?', message: 'What you changed here won’t be saved.', confirmLabel: 'Discard', cancelLabel: 'Keep editing', destructive: true });
      if (!ok) {
        Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
        return;
      }
    }
    onClose();
  }, [dirty, confirm, onClose, drag]);

  // Swipe down on the grabber or title to close. PanResponder turns finger moves into numbers:
  // dy = how far down the finger went, vy = how fast.
  const pan = useMemo(() => PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => g.dy > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_e, g) => drag.setValue(Math.max(0, g.dy)),
    onPanResponderRelease: (_e, g) => {
      if (g.dy > 110 || g.vy > 0.9) void requestClose();
      else Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start();
    },
    onPanResponderTerminate: () => Animated.spring(drag, { toValue: 0, useNativeDriver: true }).start(),
  }), [drag, requestClose]);

  // Each time the sheet opens, start from the top again.
  useEffect(() => { if (visible) drag.setValue(0); }, [visible, drag]);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={requestClose} statusBarTranslucent>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <Pressable style={s.sheetBackdrop} onPress={requestClose} accessibilityLabel="Close" accessibilityRole="button" />
        <Animated.View style={[s.sheet, tall && { height: '94%' }, { paddingBottom: insets.bottom + 14, transform: [{ translateY: drag }] }]}>
          <View {...pan.panHandlers}>
          <View style={s.grabber} />
          {/* Close on the left, then kicker + title: the header from the mockups. */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Pressable onPress={requestClose} accessibilityRole="button" accessibilityLabel="Close" style={s.close}>
              <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round"><Path d="M6 6l12 12M18 6L6 18" /></Svg>
            </Pressable>
            <View style={{ flex: 1 }}>
              {kicker ? <Body size={12} weight="heavy" color={colors.primary}>{kicker}</Body> : null}
              <Display size={28} style={{ lineHeight: 30 }}>{title}</Display>
            </View>
          </View>
          </View>
          <ScrollView style={tall ? { flex: 1 } : undefined} contentContainerStyle={{ gap: 12, paddingVertical: 12 }} keyboardShouldPersistTaps="handled">
            {children}
          </ScrollView>
          {footer}
        </Animated.View>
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
  danger: { backgroundColor: colors.danger },
  sheetBackdrop: { flex: 1, backgroundColor: 'rgba(43,35,64,0.45)' },
  sheet: { maxHeight: '90%', backgroundColor: colors.bg, borderTopLeftRadius: 32, borderTopRightRadius: 32, paddingHorizontal: 20, paddingTop: 10 },
  grabber: { alignSelf: 'center', width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, marginBottom: 10 },
  close: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
});
