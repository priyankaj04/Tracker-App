// Edit one habit's mini version and priority. Used by Settings and "Fit life around it".
import { Pressable, StyleSheet, View } from 'react-native';
import * as api from '../data/api';
import type { Habit } from '../lib/types';
import { useApp } from '../state/AppData';
import { colors } from '../theme';
import { Sheet, useFeedback } from './feedback';
import { Field } from './inputs';
import { Body, Button } from './ui';

export function MiniSheet({ habit, setHabit }: { habit: Habit | null; setHabit: (h: Habit | null) => void }) {
  const { habits, setHabits } = useApp();
  const { toast } = useFeedback();
  if (!habit) return null;
  async function save() {
    if (!habit) return;
    try {
      const saved = await api.saveHabit(habit);
      setHabits(habits.map((h) => (h.id === saved.id ? saved : h)));
      setHabit(null);
      toast(`Mini version for ${saved.name} saved`);
    } catch (e) { toast(e instanceof Error ? e.message : 'Could not save.'); }
  }
  return (
    <Sheet visible onClose={() => setHabit(null)} kicker="MINI VERSION" title={habit.name}
      footer={<Button title="Save" kind="accent" onPress={save} />}>
      <Field label="On a low-energy day, this counts" value={habit.miniVersion ?? ''} onChange={(v) => setHabit({ ...habit, miniVersion: v || null })} placeholder="5 minutes" maxLength={60} />
      <Pressable onPress={() => setHabit({ ...habit, priority: !habit.priority })} accessibilityRole="switch" accessibilityState={{ checked: habit.priority }} style={s.sheetRow}>
        <View style={{ flex: 1 }}>
          <Body size={14} weight="heavy">Priority ★</Body>
          <Body size={12} color={colors.mute}>Always the full version, even on low days.</Body>
        </View>
        <Body weight="heavy" color={habit.priority ? colors.primary : colors.mute}>{habit.priority ? 'On' : 'Off'}</Body>
      </Pressable>
    </Sheet>
  );
}

const s = StyleSheet.create({
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.soft, borderRadius: 14 },
});
