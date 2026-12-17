import type { CoachId } from './lib/types';

// Colours from the agreed mockups: soft pastels on cream, dark navy ink.
export const colors = {
  bg: '#FFFBF5',
  card: '#FFFFFF',
  line: '#EFE6DA',
  ink: '#2B2340',
  mute: '#6A6080',
  soft: '#F3EEE6',
  primary: '#5B3FB0', // links, small labels
  accent: '#E8774A',  // the ONE most important button on a screen
  lilac: '#D9CCF5',
  peach: '#FFD9C2',
  mint: '#C8EEDC',
  butter: '#FFEBA8',
  blue: '#CFE3FA',
  blush: '#F8D0DC',
  border: '#E6DCCD',  // input, stepper and chip outlines (a shade darker than `line`)
  danger: '#F2A08A',  // the confirm button in a "Remove?" dialog
};

// Text that sits ON a pastel: a dark shade of that same pastel, so small text stays readable.
export const onPastel = {
  lilac: '#4A3F63',
  peach: '#6B3A1F',
  mint: '#24533F',
  butter: '#5E5020',
  blue: '#2E4A6B',
  blush: '#7A2E48',
};

// Stronger versions of each pastel, for bars and charts (Stats) where the pastel is too faint.
export const strong = {
  lilac: '#B9A5EC',
  peach: '#F4A57E',
  mint: '#6CC9A0',
  butter: '#F2CD4A',
  blue: '#7FAEE6',
  blush: '#EE9AB4',
};

export const fonts = {
  display: 'LilitaOne_400Regular', // big titles and numbers only
  body: 'Nunito_700Bold',
  bodyHeavy: 'Nunito_900Black',
  bodyMedium: 'Nunito_600SemiBold',
};

// Each coach owns one pastel, so a habit is recognisable by colour alone.
// The lines are our own: short, encouraging, a little playful.
export const coaches: Record<CoachId, { name: string; color: string; cheers: string[]; nudge: string }> = {
  monica: {
    name: 'Monica', color: colors.lilac,
    cheers: ['Logged and filed. Beautifully organised.', 'That streak is spotless.', 'Plan followed. I love a plan.'],
    nudge: 'The day is not going to organise itself. One quick log?',
  },
  rachel: {
    name: 'Rachel', color: colors.peach,
    cheers: ['Okay, that was genuinely impressive.', 'New skill unlocked. Very stylish.', 'Look at you, crushing it.'],
    nudge: 'Five minutes counts. It really does.',
  },
  phoebe: {
    name: 'Phoebe', color: colors.mint,
    cheers: ['Your aura is extremely productive right now.', 'That was beautiful. I might write a song about it.', 'The universe noticed that one.'],
    nudge: 'Your streak has a lovely glow today. Keep it going?',
  },
  joey: {
    name: 'Joey', color: colors.butter,
    cheers: ['Stronger than yesterday. That’s the deal.', 'That one went straight to the muscles!', 'Big effort. Snack earned.'],
    nudge: 'Hey! Quick workout, then food. Deal?',
  },
  chandler: {
    name: 'Chandler', color: colors.blue,
    cheers: ['Wow. Actual productivity. I’m almost uncomfortable.', 'Code shipped. Jokes postponed.', 'Another one done. Who even are you?'],
    nudge: 'Could now be a better time to log something? Unlikely.',
  },
  ross: {
    name: 'Ross', color: colors.blush,
    cheers: ['Fun fact: consistency beats talent.', 'Knowledge acquired. Scientifically excellent.', 'That’s how real learning works.'],
    nudge: 'Switch over to something you’re learning?',
  },
};

export const COACH_IDS = Object.keys(coaches) as CoachId[];

export const pickCheer = (coach: CoachId) => {
  const list = coaches[coach].cheers;
  return list[Math.floor(Math.random() * list.length)];
};
