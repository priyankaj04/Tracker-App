// "Look how far you came" (mockup 16): photos of your own work over time, one
// gallery per habit, plus "What your data says" (src/logic/insights.ts).
// Photos go to your private 'progress' folder in Supabase Storage (needs internet).
import { Image } from 'expo-image';
import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet, useFeedback, useEdited } from '../src/components/feedback';
import { Field } from '../src/components/inputs';
import { BackHeader, Panel, PlusIcon, Screen } from '../src/components/screen';
import { Body, Button, Display } from '../src/components/ui';
import { friendlyError, isOfflineError } from '../src/lib/net';
import { MONTH_SHORT, daysBetween, parseDay } from '../src/lib/time';
import type { Habit, ProgressPhoto } from '../src/lib/types';
import { insights } from '../src/logic/insights';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { coaches, colors, onPastel } from '../src/theme';

const short = (d: string) => `${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`;
const TONE = { blue: colors.blue, butter: colors.butter, mint: colors.mint } as const;
const minuteOf = (iso: string) => { const d = new Date(iso); return d.getHours() * 60 + d.getMinutes(); };

function spanLabel(list: ProgressPhoto[]) {
  if (list.length < 2) return `${list.length} photo`;
  const days = daysBetween(list[0].takenOn, list[list.length - 1].takenOn);
  const months = Math.round(days / 30);
  return months >= 1 ? `${list.length} photos, ${months} month${months > 1 ? 's' : ''}` : `${list.length} photos, ${days} days`;
}

export default function Progress() {
  const { habits, habitsById, logs } = useApp();
  const { photos, photoLinks, addPhoto, deletePhoto, missing } = useExtras();
  const { toast, confirm } = useFeedback();
  const [adding, setAdding] = useState(false);
  const [viewing, setViewing] = useState<ProgressPhoto | null>(null);
  const found = useMemo(() => insights(logs, habitsById, minuteOf), [logs, habitsById]);

  // One gallery per habit (photos not tied to a habit go under "Other").
  const groups = useMemo(() => {
    const m = new Map<string, ProgressPhoto[]>();
    for (const p of photos) {
      const k = p.habitId && habitsById[p.habitId] ? p.habitId : 'other';
      m.set(k, [...(m.get(k) ?? []), p]);
    }
    return [...m].map(([k, list]) => ({ key: k, habit: habitsById[k] as Habit | undefined, list }));
  }, [photos, habitsById]);

  async function remove(p: ProgressPhoto) {
    const ok = await confirm({ title: 'Delete this photo?', message: 'It’s removed from your gallery and storage. This can’t be undone.', confirmLabel: 'Delete', destructive: true });
    if (!ok) return;
    try { await deletePhoto(p); setViewing(null); toast('Photo deleted'); }
    catch (e) { toast(isOfflineError(e) ? 'You’re offline. Try again with internet.' : 'Could not delete'); }
  }

  return (
    <Screen>
      <BackHeader kicker="PROGRESS + INSIGHTS" title="Look how far you came" />
      {missing ? <Body size={13} weight="heavy" color={onPastel.peach}>Run supabase/migrations/3_more.sql in Supabase to save photos.</Body> : null}

      {groups.length === 0 ? (
        <Panel title="Your gallery" right="same subject, over time">
          <Body size={13} weight="bold" color={colors.mute}>Take a photo of the same thing every few weeks: a drawing, your bookshelf, your posture. Side by side, the change shows.</Body>
        </Panel>
      ) : groups.map((g) => (
        <Panel key={g.key} title={`${g.habit?.name ?? 'Other'} gallery`} right={spanLabel(g.list)}>
          <View style={s.grid}>
            {g.list.slice(-6).map((p) => (
              <Pressable key={p.id} onPress={() => setViewing(p)} accessibilityRole="imagebutton" accessibilityLabel={`${p.caption ?? 'Photo'}, ${short(p.takenOn)}`} style={s.cell}>
                <View style={[s.photo, { backgroundColor: g.habit ? coaches[g.habit.coach].color : colors.peach }]}>
                  {photoLinks[p.path] ? <Image source={{ uri: photoLinks[p.path] }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="disk" recyclingKey={p.id} />
                    : <Body size={12} weight="heavy">{g.habit?.name ?? 'Photo'}</Body>}
                </View>
                <Body size={12} weight="heavy" color={colors.mute}>{short(p.takenOn)}</Body>
              </Pressable>
            ))}
          </View>
        </Panel>
      ))}

      <Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={s.add}>
        <PlusIcon /><Body size={14} weight="heavy">Add a photo of your work</Body>
      </Pressable>

      <Display size={21} style={{ marginTop: 4 }}>What your data says</Display>
      {found.length === 0 ? (
        <Body size={13} weight="bold" color={colors.mute}>Patterns show up after a couple of weeks of logs. Keep going.</Body>
      ) : found.map((f) => {
        const [before, after] = f.text.split(f.bold);
        return (
          <View key={f.text} style={[s.insight, { backgroundColor: TONE[f.tone] }]}>
            <Body size={13} weight="bold">{before}<Body size={13} weight="heavy">{f.bold}</Body>{after}</Body>
          </View>
        );
      })}

      <AddPhoto open={adding} habits={habits} onClose={() => setAdding(false)} onAdd={async (habitId, caption) => {
        try {
          const p = await addPhoto(habitId, caption);
          if (p) { setAdding(false); toast('Photo added to your gallery'); }
        } catch (e) { toast(isOfflineError(e) ? 'You’re offline. Photos need internet to upload.' : friendlyError(e, 'Could not add the photo')); }
      }} />

      {viewing ? (
        <Sheet visible onClose={() => setViewing(null)} kicker={short(viewing.takenOn).toUpperCase()} title={viewing.caption ?? (viewing.habitId ? habitsById[viewing.habitId]?.name ?? 'Photo' : 'Photo')}
          footer={<Button title="Delete photo" kind="soft" onPress={() => remove(viewing)} />}>
          {photoLinks[viewing.path] ? <Image source={{ uri: photoLinks[viewing.path] }} style={s.big} contentFit="contain" /> : null}
        </Sheet>
      ) : null}
    </Screen>
  );
}

function AddInner({ habits, onClose, onAdd }: { habits: Habit[]; onClose: () => void; onAdd: (habitId: string | null, caption: string | null) => Promise<void> }) {
  const [habitId, setHabitId] = useState<string | null>(habits[0]?.id ?? null);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);
  const dirty = useEdited(caption);
  return (
    <Sheet visible dirty={dirty} onClose={onClose} kicker="PROGRESS GALLERY" title="Add a photo"
      footer={<Button title={busy ? 'Uploading…' : 'Pick a photo'} kind="accent" disabled={busy}
        onPress={async () => { setBusy(true); await onAdd(habitId, caption.trim() || null); setBusy(false); }} />}>
      <Body size={13} weight="heavy">Which habit is it for?</Body>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[...habits.map((h) => ({ id: h.id as string | null, name: h.name, bg: coaches[h.coach].color })), { id: null, name: 'Other', bg: colors.soft }].map((o) => {
          const on = habitId === o.id;
          return (
            <Pressable key={o.id ?? 'other'} onPress={() => setHabitId(o.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
              style={[s.chip, { backgroundColor: o.bg, borderColor: on ? colors.ink : 'transparent' }]}>
              <Body size={13} weight="heavy">{o.name}</Body>
            </Pressable>
          );
        })}
      </View>
      <Field label="Caption (optional)" value={caption} onChange={setCaption} placeholder="Song 2: full run" maxLength={60} />
      <Body size={12} weight="bold" color={colors.mute}>Only you can see these. They’re stored in your private folder.</Body>
    </Sheet>
  );
}
function AddPhoto(props: { open: boolean } & Parameters<typeof AddInner>[0]) {
  return props.open ? <AddInner {...props} /> : null;
}

const s = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cell: { width: '31.5%', gap: 4 },
  photo: { aspectRatio: 1, borderRadius: 16, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' },
  add: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, minHeight: 52, borderRadius: 18, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.border },
  insight: { borderRadius: 14, paddingVertical: 10, paddingHorizontal: 14 },
  chip: { minHeight: 44, borderRadius: 14, paddingHorizontal: 14, justifyContent: 'center', borderWidth: 2.5 },
  big: { width: '100%', aspectRatio: 1, borderRadius: 18 },
});
