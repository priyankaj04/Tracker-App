// The phone's own time and date pickers (Material style on Android), from @expo/ui.
// They open as a dialog the moment they are drawn, so a screen shows one only
// while the person is picking: `{picking ? <TimeDialog ... onClose={() => setPicking(false)} /> : null}`.
//
// Used by TimeStepper and DayStepper (inputs.tsx): tap the time or date in the
// middle to jump straight to any value; −15 / +15 stay for small nudges.
import { DateTimePicker } from '@expo/ui/community/datetime-picker';
import { parseDay, dayKey } from '../lib/time';
import { colors } from '../theme';

/** Minutes after midnight → a Date today at that time (the picker works with Dates). */
const atMinutes = (m: number) => { const d = new Date(); d.setHours(Math.floor(m / 60), m % 60, 0, 0); return d; };

export function TimeDialog({ minutes, onPick, onClose }: { minutes: number; onPick: (m: number) => void; onClose: () => void }) {
  return (
    <DateTimePicker
      mode="time"
      value={atMinutes(minutes)}
      accentColor={colors.primary}
      themeVariant="light"
      onValueChange={(_e, date) => { onClose(); onPick(date.getHours() * 60 + date.getMinutes()); }}
      onDismiss={onClose}
    />
  );
}

/** `day`, `min` and `max` are day keys like "2026-12-20". */
export function DateDialog({ day, min, max, onPick, onClose }: { day: string; min?: string; max?: string; onPick: (day: string) => void; onClose: () => void }) {
  return (
    <DateTimePicker
      mode="date"
      value={parseDay(day)}
      minimumDate={min ? parseDay(min) : undefined}
      maximumDate={max ? parseDay(max) : undefined}
      accentColor={colors.primary}
      themeVariant="light"
      onValueChange={(_e, date) => { onClose(); onPick(dayKey(date)); }}
      onDismiss={onClose}
    />
  );
}
