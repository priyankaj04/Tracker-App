import { AccessibilityInfo } from 'react-native';
// Sounds and vibration, in one place. Screens don't call these directly: they use
// celebrate() / tap feedback from src/components/feedback.tsx.
//
// The sounds are our own, made by scripts/make-sounds.py. They mix with your music
// (never pause it) and stay silent when the phone is on silent.
import { type AudioPlayer, createAudioPlayer, setAudioModeAsync } from 'expo-audio';
import * as Haptics from 'expo-haptics';

export type SoundName = 'done' | 'cheer' | 'coin' | 'pop' | 'streak';

const FILES: Record<SoundName, number> = {
  done: require('../../assets/sounds/done.wav'),
  cheer: require('../../assets/sounds/cheer.wav'),
  coin: require('../../assets/sounds/coin.wav'),
  pop: require('../../assets/sounds/pop.wav'),
  streak: require('../../assets/sounds/streak.wav'),
};

let soundsOn = true;
let players: Partial<Record<SoundName, AudioPlayer>> = {};
let ready = false;

/** Called once at start-up and whenever the Settings switch changes. */
export function setSoundsOn(on: boolean) { soundsOn = on; }

async function prepare() {
  if (ready) return;
  ready = true;
  try {
    await setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers', shouldPlayInBackground: false });
  } catch { /* older phones: defaults are fine */ }
  players = Object.fromEntries((Object.keys(FILES) as SoundName[]).map((k) => {
    const p = createAudioPlayer(FILES[k]);
    p.volume = k === 'pop' ? 0.35 : 0.6;
    return [k, p];
  }));
}

export function play(name: SoundName) {
  if (!soundsOn) return;
  void prepare().then(() => {
    const p = players[name];
    if (!p) return;
    try { void p.seekTo(0); p.play(); } catch { /* a missed sound is never worth a crash */ }
  });
}

/** Light tick for ordinary taps. */
export const tapHaptic = () => { void Haptics.selectionAsync().catch(() => {}); };
export const pressHaptic = () => { void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {}); };
export const successHaptic = () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {}); };
export const warnHaptic = () => { void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => {}); };

// "Remove animations" in the phone's accessibility settings. Read once at start and
// kept up to date; confetti, the intro and the flame's flicker skip themselves when it's on.
let reduceMotion = false;
AccessibilityInfo.isReduceMotionEnabled().then((on) => { reduceMotion = on; }).catch(() => {});
AccessibilityInfo.addEventListener('reduceMotionChanged', (on) => { reduceMotion = on; });
export const prefersReducedMotion = () => reduceMotion;
