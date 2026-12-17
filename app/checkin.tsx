// Morning check-in (mockup: Checkin.dc.html).
// Pick your energy. On a Drained or Low morning, Monica suggests switching
// today's non-priority habits to their mini versions; "Use this plan" saves
// that as a new plan version, "Keep full plan" saves only the check-in.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Display, Kicker, StickerSlot, Tag } from '../src/components/ui';
import { dayKey, formatMinutes, nowMinutes } from '../src/lib/time';
import type { Energy } from '../src/lib/types';
import { applyEnergy, isLowEnergy } from '../src/logic/energy';
import { tapHaptic } from '../src/lib/effects';
import { useApp } from '../src/state/AppData';
import { useStickerOfDay } from '../src/state/useStickerOfDay';
import { coaches, colors, onPastel } from '../src/theme';

const LEVELS: { id: Energy; label: string; bg: string }[] = [
  { id: 'drained', label: 'Drained', bg: colors.soft },
  { id: 'low', label: 'Low', bg: colors.peach },
  { id: 'okay', label: 'Okay', bg: colors.butter },
  { id: 'great', label: 'Great', bg: colors.mint },
];

/** Monica's line for the energy you picked. Our own words. */
function monicaSays(energy: Energy | null, switched: number): string {
  if (!energy) return 'One tap. I’ll shape today around how you actually feel.';
  if (energy === 'great') return 'Great! Full plan, full cups. Let’s go.';
  if (energy === 'okay') return 'Okay is a perfectly good day. The plan stays as it is.';
  if (switched === 0) return 'Nothing to shrink today: your priorities stay full, and the rest have no mini version yet.';
  const n = `${switched} habit${switched > 1 ? 's' : ''}`;
  return energy === 'low'
    ? `Low day? No problem. I swapped ${n} to the mini version. Your streak stays safe.`
    : `Running on empty? I made today lighter: ${n} on mini. Resting is part of the plan.`;
}

export default function Checkin() {
  const { todayPlan, habitsById, saveCheckin } = useApp(); // the full plan: this screen shows what would change
  const [energy, setEnergy] = useState<Energy | null>(null);
  const [saving, setSaving] = useState(false);
  const { sticker, uri } = useStickerOfDay(dayKey());

  const planned = useMemo(() => (todayPlan?.items ?? []).filter((i) => habitsById[i.habitId]), [todayPlan, habitsById]);
  const adjusted = useMemo(() => (energy ? applyEnergy(planned, habitsById, energy) : { items: planned, switched: [] }), [energy, planned, habitsById]);

  async function done(usePlan: boolean) {
    if (!energy) return;
    setSaving(true);
    // Only the check-in is saved; Home works out the MINI tags from it.
    await saveCheckin(energy, usePlan);
    router.back();
  }

  const low = energy !== null && isLowEnergy(energy);

  return (
    <SafeAreaView style={s.safe}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Kicker>GOOD MORNING · {formatMinutes(nowMinutes())}</Kicker>
            <Display size={28}>How’s your energy today?</Display>
          </View>
          <StickerSlot label="Morning sticker" size={76} tint={colors.butter} uri={uri} cacheKey={sticker?.id} />
        </View>

        <View style={s.levels} accessibilityRole="radiogroup">
          {LEVELS.map((l) => {
            const on = energy === l.id;
            return (
              <Pressable key={l.id} onPress={() => { tapHaptic(); setEnergy(l.id); }} accessibilityRole="radio" accessibilityState={{ checked: on }}
                style={[s.level, { backgroundColor: l.bg }, on && s.levelOn]}>
                <Body size={13} weight="heavy">{l.label}</Body>
              </Pressable>
            );
          })}
        </View>

        <View style={s.note}>
          <Body size={14}><Body size={14} weight="heavy">{coaches.monica.name}:</Body> {monicaSays(energy, adjusted.switched.length)}</Body>
        </View>

        {energy ? (
          <>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Display size={18}>{low ? 'Today, adjusted' : 'Today'}</Display>
              {low ? <Body size={12} color={colors.mute}>full → mini</Body> : null}
            </View>
            {adjusted.items.map((item) => {
              const h = habitsById[item.habitId];
              const original = planned.find((p) => p.habitId === item.habitId);
              const mini = item.mini && h.miniVersion;
              const why = mini
                ? `mini version · ${item.duration} min instead of ${original?.duration ?? h.durationMin}`
                : !low ? `${formatMinutes(item.start)}`
                : h.priority ? 'kept full: it’s a priority'
                : !h.miniVersion ? 'kept full: no mini version yet'
                : 'kept full';
              return (
                <View key={item.habitId} style={[s.row, { backgroundColor: coaches[h.coach].color }]}>
                  <View style={{ flex: 1 }}>
                    <Body size={14} weight="heavy">{mini ? `${h.name} → ${h.miniVersion}` : `${h.name} · ${item.duration} min`}</Body>
                    <Body size={11} color={onPastel.lilac}>{why}</Body>
                  </View>
                  <Tag>{mini ? 'MINI' : 'FULL'}</Tag>
                </View>
              );
            })}
            {adjusted.items.length === 0 ? <Body color={colors.mute}>Nothing planned today. Any log still counts.</Body> : null}
          </>
        ) : null}
      </ScrollView>

      <View style={s.bottom}>
        {low && adjusted.switched.length ? (
          <>
            <Button title="Keep full plan" kind="outline" style={{ flex: 1 }} onPress={() => done(false)} disabled={saving} />
            <Button title="Use this plan" kind="accent" style={{ flex: 1 }} onPress={() => done(true)} disabled={saving} />
          </>
        ) : (
          <Button title={energy ? 'Start my day' : 'Pick one above'} kind="accent" style={{ flex: 1 }} onPress={() => done(false)} disabled={!energy || saving} />
        )}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  pad: { padding: 20, gap: 12 },
  levels: { flexDirection: 'row', gap: 6 },
  level: { flex: 1, height: 64, borderRadius: 16, alignItems: 'center', justifyContent: 'center', borderWidth: 2.5, borderColor: 'transparent' },
  levelOn: { borderColor: colors.ink },
  note: { backgroundColor: colors.lilac, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  bottom: { flexDirection: 'row', gap: 10, paddingHorizontal: 20, paddingBottom: 18 },
});
