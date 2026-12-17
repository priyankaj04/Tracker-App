// Form pieces shared by the Habits dialog, Settings and the quiz.
// The big one is TimeStepper: change a time with −15 / +15 taps instead of typing "07:30",
// or tap the time itself to open the phone's clock picker (pickers.tsx).
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { WEEKDAY_SHORT, addDays, formatMinutes, prettyDay, toMinutes } from '../lib/time';
import type { CoachId } from '../lib/types';
import { COACH_IDS, coaches, colors, fonts } from '../theme';
import { DateDialog, TimeDialog } from './pickers';
import { Body } from './ui';

const pad = (n: number) => String(n).padStart(2, '0');
/** 450 → "07:30" (the 24-hour form the database stores). */
export const toHHMM = (m: number) => `${pad(Math.floor(m / 60) % 24)}:${pad(m % 60)}`;

/**
 * A time you move in 15-minute steps (long-press a button for 1-hour jumps).
 * `value` is "HH:MM" or null. With `autoLabel`, null means "let the planner choose"
 * and an extra button switches between Auto and a fixed time.
 */
export function TimeStepper({ label, value, onChange, min = 0, max = 23 * 60 + 45, autoLabel, step = 15 }: {
  label: string; value: string | null; onChange: (v: string | null) => void;
  min?: number; max?: number; autoLabel?: string; step?: number;
}) {
  const minutes = value ? toMinutes(value) : null;
  const [picking, setPicking] = useState(false);
  const clamp = (m: number) => Math.max(min, Math.min(max, m));
  const move = (delta: number) => {
    const base = minutes ?? 7 * 60; // starting from Auto: begin at 7:00 AM
    const next = Math.max(min, Math.min(max, Math.round((base + delta) / step) * step));
    onChange(toHHMM(next));
  };
  return (
    <View style={{ gap: 6 }}>
      <Body size={13} weight="heavy">{label}</Body>
      <View style={s.stepper}>
        <Pressable onPress={() => move(-step)} onLongPress={() => move(-60)} accessibilityRole="button"
          accessibilityLabel={`${label}: ${step} minutes earlier`} style={s.stepBtn}>
          <Body weight="heavy">−{step}</Body>
        </Pressable>
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityHint="Opens a clock to pick any time"
          accessibilityLabel={`${label}: ${minutes === null ? autoLabel ?? 'not set' : formatMinutes(minutes)}`}
          style={s.pick} accessibilityLiveRegion="polite">
          <Body size={18} weight="heavy" style={s.underline}>{minutes === null ? autoLabel ?? '—' : formatMinutes(minutes)}</Body>
        </Pressable>
        <Pressable onPress={() => move(step)} onLongPress={() => move(60)} accessibilityRole="button"
          accessibilityLabel={`${label}: ${step} minutes later`} style={s.stepBtn}>
          <Body weight="heavy">+{step}</Body>
        </Pressable>
      </View>
      {picking ? (
        <TimeDialog minutes={minutes ?? 7 * 60} onClose={() => setPicking(false)} onPick={(m) => onChange(toHHMM(clamp(m)))} />
      ) : null}
      {autoLabel ? (
        <Pressable onPress={() => onChange(minutes === null ? toHHMM(7 * 60) : null)} accessibilityRole="switch"
          accessibilityState={{ checked: minutes === null }} style={s.autoRow}>
          <Body size={12} weight="heavy" color={colors.primary}>
            {minutes === null ? 'Pick a fixed time instead' : `Use “${autoLabel}” instead`}
          </Body>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Field({ label, value, onChange, placeholder, numeric, maxLength, multiline }: {
  label: string; value: string; onChange: (v: string) => void; placeholder?: string; numeric?: boolean; maxLength?: number;
  multiline?: boolean; // several lines, e.g. a checklist
}) {
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Body size={13} weight="heavy">{label}</Body>
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={colors.mute}
        keyboardType={numeric ? 'decimal-pad' : 'default'} accessibilityLabel={label} maxLength={maxLength}
        multiline={multiline} style={[s.input, multiline && { height: 120, paddingTop: 10, textAlignVertical: 'top' }]} />
    </View>
  );
}

/** A row of equal buttons where exactly one is chosen (mockup: "How you log it"). */
export function Segmented<T extends string>({ label, options, value, onPick }: {
  label: string; options: { id: T; label: string }[]; value: T; onPick: (v: T) => void;
}) {
  return (
    <View style={{ gap: 6 }}>
      <Body size={13} weight="heavy">{label}</Body>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
        {options.map((o) => {
          const on = o.id === value;
          return (
            <Pressable key={o.id} onPress={() => onPick(o.id)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[s.seg, on && s.segOn]}>
              <Body size={13} weight="heavy" color={on ? '#fff' : colors.ink}>{o.label}</Body>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Six coach squares with initials (mockup 9). */
export function CoachPicker({ value, onPick }: { value: CoachId; onPick: (c: CoachId) => void }) {
  return (
    <View style={{ gap: 6 }}>
      <Body size={13} weight="heavy">Coach</Body>
      <View style={{ flexDirection: 'row', gap: 6 }} accessibilityRole="radiogroup">
        {COACH_IDS.map((c) => {
          const on = c === value;
          return (
            <Pressable key={c} onPress={() => onPick(c)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              accessibilityLabel={coaches[c].name} style={[s.coach, { backgroundColor: coaches[c].color }, on && s.coachOn]}>
              <Body size={15} weight="heavy">{coaches[c].name[0]}</Body>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** Number with − and + (days a week, minutes...). */
export function NumberStepper({ label, value, onChange, min, max, step = 1, suffix }: {
  label: string; value: number; onChange: (v: number) => void; min: number; max: number; step?: number; suffix?: string;
}) {
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Body size={13} weight="heavy">{label}</Body>
      <View style={s.stepper}>
        <Pressable onPress={() => onChange(Math.max(min, value - step))} accessibilityRole="button" accessibilityLabel={`Less ${label}`} style={s.stepBtnSmall}>
          <Body weight="heavy" size={18}>−</Body>
        </Pressable>
        <Body size={16} weight="heavy" style={{ flex: 1, textAlign: 'center' }}>{value}{suffix ? ` ${suffix}` : ''}</Body>
        <Pressable onPress={() => onChange(Math.min(max, value + step))} accessibilityRole="button" accessibilityLabel={`More ${label}`} style={s.stepBtnSmall}>
          <Body weight="heavy" size={18}>+</Body>
        </Pressable>
      </View>
    </View>
  );
}

/** A date moved a day at a time (hold for a week). `value` is a day key "2026-12-20". */
export function DayStepper({ label, value, onChange, min, max }: {
  label: string; value: string; onChange: (v: string) => void; min?: string; max?: string;
}) {
  const [picking, setPicking] = useState(false);
  const move = (n: number) => {
    let next = addDays(value, n);
    if (min && next < min) next = min;
    if (max && next > max) next = max;
    onChange(next);
  };
  return (
    <View style={{ flex: 1, gap: 6 }}>
      <Body size={13} weight="heavy">{label}</Body>
      <View style={s.stepper}>
        <Pressable onPress={() => move(-1)} onLongPress={() => move(-7)} accessibilityRole="button" accessibilityLabel={`${label}: a day earlier`} style={s.stepBtnSmall}>
          <Body weight="heavy" size={18}>−</Body>
        </Pressable>
        <Pressable onPress={() => setPicking(true)} accessibilityRole="button" accessibilityLabel={`${label}: ${prettyDay(value)}`}
          accessibilityHint="Opens a calendar to pick any day" style={s.pick}>
          <Body size={14} weight="heavy" style={[{ textAlign: 'center' }, s.underline]}>{prettyDay(value)}</Body>
        </Pressable>
        <Pressable onPress={() => move(1)} onLongPress={() => move(7)} accessibilityRole="button" accessibilityLabel={`${label}: a day later`} style={s.stepBtnSmall}>
          <Body weight="heavy" size={18}>+</Body>
        </Pressable>
      </View>
      {picking ? <DateDialog day={value} min={min} max={max} onClose={() => setPicking(false)} onPick={onChange} /> : null}
    </View>
  );
}

export function WeekdayPicker({ value, onChange }: { value: number[]; onChange: (days: number[]) => void }) {
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {WEEKDAY_SHORT.map((d, i) => {
        const on = value.includes(i);
        return (
          <Pressable key={d} onPress={() => onChange(on ? value.filter((x) => x !== i) : [...value, i].sort((a, b) => a - b))}
            accessibilityRole="checkbox" accessibilityState={{ checked: on }} style={[s.day, on && s.segOn]}>
            <Body size={13} weight="heavy" color={on ? '#fff' : colors.ink}>{d}</Body>
          </Pressable>
        );
      })}
    </View>
  );
}

/** The on/off switch from the mockups: dark when on. */
export function Switch({ on }: { on: boolean }) {
  return (
    <View style={[s.switch, { backgroundColor: on ? colors.ink : colors.border }]}>
      <View style={[s.knob, on ? { right: 3 } : { left: 3 }]} />
    </View>
  );
}

const s = StyleSheet.create({
  stepper: { flexDirection: 'row', alignItems: 'center', gap: 8, backgroundColor: colors.bg, borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, padding: 4 },
  stepBtn: { minWidth: 56, height: 44, borderRadius: 11, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  stepBtnSmall: { width: 44, height: 40, borderRadius: 11, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  autoRow: { minHeight: 32, justifyContent: 'center' },
  pick: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  underline: { textDecorationLine: 'underline', textDecorationStyle: 'dotted', textDecorationColor: colors.mute },
  input: { height: 46, borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, paddingHorizontal: 12, fontFamily: fonts.bodyHeavy, fontSize: 16, color: colors.ink, backgroundColor: colors.bg },
  seg: { flex: 1, height: 44, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: colors.ink, borderColor: colors.ink },
  coach: { flex: 1, height: 48, borderRadius: 14, alignItems: 'center', justifyContent: 'center', borderWidth: 3, borderColor: 'transparent' },
  coachOn: { borderColor: colors.ink },
  day: { minWidth: 44, height: 40, borderRadius: 12, borderWidth: 1.5, borderColor: colors.border, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 8 },
  switch: { width: 46, height: 28, borderRadius: 14 },
  knob: { position: 'absolute', top: 3, width: 22, height: 22, borderRadius: 11, backgroundColor: '#fff' },
});
