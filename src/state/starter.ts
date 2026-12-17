import type { Habit } from '../lib/types';

/** The habits you listed, ready to add with one tap. Edit anything later. */
export const STARTER_HABITS: Omit<Habit, 'id' | 'sortOrder' | 'priority'>[] = [
  { name: 'Gym', logType: 'timer', unit: 'min', goalAmount: 45, daysPerWeek: 4, coach: 'joey', preferredTime: '07:00', durationMin: 45, miniVersion: '15 push-ups + 10 squats' },
  { name: 'Weight check-in', logType: 'amount', unit: 'kg', goalAmount: null, daysPerWeek: 3, coach: 'monica', preferredTime: '07:50', durationMin: 5, miniVersion: null },
  { name: 'Calisthenics', logType: 'amount', unit: 'reps', goalAmount: 50, daysPerWeek: 3, coach: 'joey', preferredTime: '08:00', durationMin: 20, miniVersion: '20 reps total' },
  { name: 'Coding', logType: 'timer', unit: 'min', goalAmount: 60, daysPerWeek: 6, coach: 'chandler', preferredTime: '20:00', durationMin: 60, miniVersion: 'Fix one small bug' },
  { name: 'Learning', logType: 'timer', unit: 'min', goalAmount: 40, daysPerWeek: 5, coach: 'ross', preferredTime: '17:30', durationMin: 40, miniVersion: 'One 10-min video' },
  { name: 'Skills development', logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 3, coach: 'rachel', preferredTime: null, durationMin: 30, miniVersion: null },
  { name: 'Market research', logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 2, coach: 'ross', preferredTime: null, durationMin: 30, miniVersion: 'Read one article' },
  { name: 'Badminton', logType: 'amount', unit: 'min', goalAmount: 60, daysPerWeek: 2, coach: 'joey', preferredTime: '18:30', durationMin: 60, miniVersion: null },
  { name: 'Guitar', logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 5, coach: 'phoebe', preferredTime: '21:30', durationMin: 30, miniVersion: '5 min of chords' },
  { name: 'Drawing', logType: 'timer', unit: 'min', goalAmount: 30, daysPerWeek: 3, coach: 'rachel', preferredTime: null, durationMin: 30, miniVersion: 'One 5-min sketch' },
  { name: 'Journaling', logType: 'tap', unit: 'entry', goalAmount: null, daysPerWeek: 7, coach: 'phoebe', preferredTime: '22:30', durationMin: 10, miniVersion: 'One line' },
];
