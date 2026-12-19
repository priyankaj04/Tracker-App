// Settings: everything that isn't a habit. Opened from the gear on the Habits tab.
//   You       name, wake / weekend wake / sleep (in a dialog with −15 / +15 steppers)
//   Fixed times  college, work... (tap one to edit it in a dialog, or add a new one)
//   Mini versions, stickers, the setup quiz, sign out.
//   App       version + build, which over-the-air update is running, check for updates.
// Every save shows a toast; anything destructive asks first in a dialog.
import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Application from 'expo-application';
import * as Updates from 'expo-updates';
import Svg, { Path } from 'react-native-svg';
import { Sheet, useFeedback, useEdited } from '../src/components/feedback';
import { Field, TimeStepper, WeekdayPicker } from '../src/components/inputs';
import { Body, Button, Card, Display, StickerSlot } from '../src/components/ui';
import * as api from '../src/data/api';
import { exportMyData } from '../src/data/export';
import { MiniSheet } from '../src/components/MiniSheet';
import { addFromPhone, licenseLabel } from '../src/data/stickers';
import { OFFLINE_STICKERS, friendlyError, isOfflineError } from '../src/lib/net';
import { supabase } from '../src/lib/supabase';
import { WEEKDAY_SHORT, dayKey, formatMinutes, prettyDay, toMinutes } from '../src/lib/time';
import type { FixedBlock, Habit, Profile, Sticker } from '../src/lib/types';
import { MAX_SEASON } from '../src/logic/rewards';
import { useApp } from '../src/state/AppData';
import { colors, onPastel } from '../src/theme';
import { updateProfileFields } from '../src/data/extras';
import { setSoundsOn } from '../src/lib/effects';
import { useAuto } from '../src/state/Auto';

const pretty = (hhmm: string | null) => (hhmm ? formatMinutes(toMinutes(hhmm)) : '—');

// Mockup 20 "Central Perk at night": navy page, lighter navy cards, butter kicker, orange switches.
const NIGHT = { bg: colors.ink, card: '#3A2F55', text: '#FFFBF5', sub: '#BBAFD0', kicker: '#F2CD4A' };

export default function Settings() {
  const { profile, blocks, habits, setProfile } = useApp();
  const { confirm } = useFeedback();
  const [youOpen, setYouOpen] = useState(false);
  const [block, setBlock] = useState<BlockDraft | null>(null);
  const [mini, setMini] = useState<Habit | null>(null);

  const { toast, celebrate } = useFeedback();
  const [exporting, setExporting] = useState(false);
  const { settings: auto } = useAuto();
  const soundsOn = profile?.sounds ?? true;
  const autoOn = [auto.health?.on && 'Health Connect', auto.sms?.on && 'bank SMS', auto.gmail?.on && 'Gmail'].filter(Boolean) as string[];
  const autoSub = autoOn.length ? `On: ${autoOn.join(', ')}` : 'Health Connect, bank SMS, Gmail receipts';

  async function toggleSounds() {
    if (!profile) return;
    const next = !soundsOn;
    setSoundsOn(next);
    setProfile({ ...profile, sounds: next });
    if (next) celebrate('done');
    try { await updateProfileFields(profile.id, { sounds: next }); toast(next ? 'Sounds on' : 'Sounds off'); }
    catch { toast('Saved on this phone only. Run 3_more.sql to keep it.'); }
  }
  async function doExport() {
    if (exporting) return;
    setExporting(true);
    try { const n = await exportMyData(); toast(`Exported ${n} rows`); }
    catch (e) { toast(friendlyError(e, 'Export failed. Check your internet.')); }
    finally { setExporting(false); }
  }

  async function rerunQuiz() {
    const ok = await confirm({ title: 'Re-run the setup quiz?', message: 'Your habits and logs stay. Your answers update your times and today’s plan.', confirmLabel: 'Start quiz' });
    if (ok) router.push('/setup');
  }

  async function signOut() {
    const ok = await confirm({ title: 'Sign out?', message: 'Anything not yet sent stays on this phone and goes up next time you sign in.', confirmLabel: 'Sign out', destructive: true });
    if (ok) await supabase.auth.signOut();
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: NIGHT.bg }} edges={['top']}>
      <StatusBar style="light" />
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={NIGHT.text} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5l-7 7 7 7" /></Svg>
          </Pressable>
          <View>
            <Body size={12} weight="heavy" color={NIGHT.kicker}>SETTINGS</Body>
            <Display size={28} style={{ color: NIGHT.text, lineHeight: 30 }}>Central Perk at night</Display>
          </View>
        </View>

        <Section title="You">
          <Row title={profile?.displayName ?? 'You'} sub={profile ? `Wake ${pretty(profile.wakeTime)} · weekends ${pretty(profile.weekendWakeTime ?? profile.wakeTime)} · sleep ${pretty(profile.sleepTime)}` : ''}
            onPress={() => setYouOpen(true)} />
        </Section>

        <Section title="Fixed times" note="Nothing is ever planned inside these.">
          {blocks.map((b) => (
            <Row key={b.id} title={b.label} sub={`${pretty(b.startTime)}–${pretty(b.endTime)} · ${b.weekdays.map((d) => WEEKDAY_SHORT[d]).join(' ')}`} onPress={() => setBlock({ ...b })} />
          ))}
          <Row title="+ Add a fixed time" sub="College, work, classes, commute" onPress={() => setBlock({ label: '', weekdays: [1, 2, 3, 4, 5], startTime: '09:00', endTime: '17:00' })} />
        </Section>

        <Section title="Calendar + modes">
          <Row title="Fit life around it" sub="Phone calendar, exam mode, travel mode, sick day" onPress={() => router.push('/life')} />
          <Row title="Log it for me" sub={autoSub} onPress={() => router.push('/auto')} />
        </Section>

        <Section title="Sound + feel">
          <Pressable onPress={toggleSounds} accessibilityRole="switch" accessibilityState={{ checked: soundsOn }} accessibilityLabel="Sounds"
            style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
            <View style={{ flex: 1 }}>
              <Body size={14} weight="heavy" color={NIGHT.text}>Sounds</Body>
              <Body size={12} weight="heavy" color={NIGHT.sub}>Soft chimes when you log, finish the day or hit a streak. Quiet when the phone is on silent.</Body>
            </View>
            <View style={[s.switch, { backgroundColor: soundsOn ? colors.accent : '#5A4E75' }]}>
              <View style={[s.knob, soundsOn ? { right: 3 } : { left: 3 }]} />
            </View>
          </Pressable>
        </Section>

        <Section title="Mini versions" note="What counts on a low-energy day. ★ = priority, never switched.">
          {habits.map((h) => (
            <Row key={h.id} title={`${h.name}${h.priority ? ' ★' : ''}`} sub={h.miniVersion ?? 'Add one'} onPress={() => setMini({ ...h })} />
          ))}
        </Section>

        <StickersSection />

        <Section title="Your data">
          <Row title="Edit past logs" sub="Fix or delete any log from the last week" onPress={() => router.navigate('/history')} />
          <Row title="Export my data" sub={exporting ? 'Preparing…' : 'Spreadsheet (CSV) of every log, plan and expense'} onPress={doExport} />
        </Section>

        <Section title="More">
          <Row title="Re-run the setup quiz" sub="Update your times and goals" onPress={rerunQuiz} />
          <Row title="Sign out" sub="Your data stays safe in your account" onPress={signOut} />
        </Section>

        <AppVersion />
        <View style={{ height: 30 }} />
      </ScrollView>

      {profile ? <YouSheet visible={youOpen} profile={profile} onClose={() => setYouOpen(false)} /> : null}
      <BlockSheet draft={block} setDraft={setBlock} />
      <MiniSheet habit={mini} setHabit={setMini} />
    </SafeAreaView>
  );
}

/**
 * Which version is on this phone, and a button to fetch a new one.
 *  - Version + build come from the installed APK (app.json "version" / "versionCode").
 *  - "Update" is the over-the-air JavaScript update (EAS Update) running on top of it:
 *    `npm run update` publishes one; the app downloads it on launch or when you tap here.
 */
function AppVersion() {
  const { toast } = useFeedback();
  const [checking, setChecking] = useState(false);
  const version = `Version ${Application.nativeApplicationVersion ?? '?'} · build ${Application.nativeBuildVersion ?? '?'}`;
  const when = Updates.createdAt
    ? `${prettyDay(dayKey(Updates.createdAt))}, ${formatMinutes(Updates.createdAt.getHours() * 60 + Updates.createdAt.getMinutes())}`
    : '';
  const running = Updates.isEmbeddedLaunch || !Updates.updateId
    ? 'No updates yet: running the code from the install'
    : `Update from ${when} (${Updates.updateId.slice(0, 8)})`;

  async function check() {
    if (!Updates.isEnabled) { toast('Updates only work in the installed app'); return; }
    setChecking(true);
    try {
      const result = await Updates.checkForUpdateAsync();
      if (!result.isAvailable) { toast('You have the latest version'); return; }
      await Updates.fetchUpdateAsync();
      toast('Update downloaded. Restarting…');
      await Updates.reloadAsync(); // restarts the app on the new code
    } catch (e) {
      toast(friendlyError(e, 'Could not check for updates'));
    } finally {
      setChecking(false);
    }
  }

  return (
    <Section title="App">
      <Row title={version} sub={checking ? 'Checking for updates…' : `${running}. Tap to check for updates.`} onPress={check} />
    </Section>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      <Body size={12} weight="heavy" color={NIGHT.kicker}>{title.toUpperCase()}</Body>
      {note ? <Body size={12} weight="heavy" color={NIGHT.sub}>{note}</Body> : null}
      <View style={s.group}>{children}</View>
    </View>
  );
}

function Row({ title, sub, onPress }: { title: string; sub?: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={title} style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      <View style={{ flex: 1 }}>
        <Body size={14} weight="heavy" color={NIGHT.text}>{title}</Body>
        {sub ? <Body size={12} weight="heavy" color={NIGHT.sub} numberOfLines={2}>{sub}</Body> : null}
      </View>
      <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={NIGHT.text} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
    </Pressable>
  );
}

/** Name and day edges. Times move in 15-minute steps. */
function YouSheet({ visible, profile, onClose }: { visible: boolean; profile: Profile; onClose: () => void }) {
  const { setProfile, replanToday } = useApp();
  const { toast } = useFeedback();
  const [d, setD] = useState(profile);
  const [busy, setBusy] = useState(false);
  const wake = toMinutes(d.wakeTime);
  const sleep = toMinutes(d.sleepTime);
  const bad = sleep <= wake ? 'Sleep has to be after you wake up.' : null;
  const dirty = useEdited(d, visible);

  async function save() {
    if (bad) return toast(bad);
    setBusy(true);
    try {
      const next = { ...d, displayName: d.displayName.trim() || 'You' };
      await api.updateProfile(next);
      setProfile(next);
      await replanToday();
      onClose();
      toast('Your times are saved · plan refreshed');
    } catch (e) {
      toast(friendlyError(e, 'Could not save. Check your internet.'));
    } finally { setBusy(false); }
  }

  return (
    <Sheet visible={visible} dirty={dirty} onClose={onClose} kicker="YOU" title="Your day edges"
      footer={<Button title={busy ? 'Saving…' : 'Save'} kind="accent" onPress={save} disabled={busy} />}>
      <Field label="Name in episode titles" value={d.displayName} onChange={(v) => setD({ ...d, displayName: v })} maxLength={24} />
      <TimeStepper label="Wake up (weekdays)" value={d.wakeTime} onChange={(v) => v && setD({ ...d, wakeTime: v })} min={4 * 60} max={12 * 60} />
      <TimeStepper label="Wake up (weekends)" value={d.weekendWakeTime} onChange={(v) => setD({ ...d, weekendWakeTime: v })} min={4 * 60} max={13 * 60} autoLabel="Same as weekdays" />
      <TimeStepper label="Sleep" value={d.sleepTime} onChange={(v) => v && setD({ ...d, sleepTime: v })} min={19 * 60} max={23 * 60 + 45} />
      {bad ? <Body size={12} color={colors.accent}>{bad}</Body> : null}
    </Sheet>
  );
}

type BlockDraft = Omit<FixedBlock, 'id'> & { id?: string };

function BlockSheet({ draft, setDraft }: { draft: BlockDraft | null; setDraft: (d: BlockDraft | null) => void }) {
  const { saveBlock, deleteBlock, replanToday } = useApp();
  const { toast, confirm } = useFeedback();
  const [busy, setBusy] = useState(false);
  const dirty = useEdited(draft, draft !== null);
  if (!draft) return null;
  const bad = toMinutes(draft.endTime) <= toMinutes(draft.startTime) ? 'End has to be after start.'
    : draft.weekdays.length === 0 ? 'Pick at least one day.' : null;

  // The new list of fixed times goes straight into the replan (state only updates on the next render).
  async function after(message: string, next: FixedBlock[]) {
    setDraft(null);
    await replanToday(undefined, undefined, next);
    toast(message);
  }

  async function save() {
    if (!draft) return;
    if (bad) return toast(bad);
    setBusy(true);
    try {
      const label = draft.label.trim() || 'Busy';
      await after(`${label} saved · plan refreshed`, await saveBlock({ ...draft, label }));
    } catch (e) { toast(friendlyError(e, 'Could not save.')); } finally { setBusy(false); }
  }

  async function remove() {
    if (!draft?.id) return;
    const ok = await confirm({ title: `Remove ${draft.label}?`, message: 'Habits can be planned in this time again.', confirmLabel: 'Remove', destructive: true });
    if (!ok) return;
    try { await after(`${draft.label} removed`, await deleteBlock(draft.id)); } catch (e) { toast(friendlyError(e, 'Could not remove.')); }
  }

  return (
    <Sheet visible dirty={dirty} onClose={() => setDraft(null)} kicker="FIXED TIME" title={draft.id ? draft.label : 'Add a fixed time'}
      footer={(
        <View style={{ gap: 8 }}>
          <Button title={busy ? 'Saving…' : 'Save'} kind="accent" onPress={save} disabled={busy} />
          {draft.id ? <Button title="Remove" kind="soft" onPress={remove} /> : null}
        </View>
      )}>
      <Field label="What is it?" value={draft.label} onChange={(v) => setDraft({ ...draft, label: v })} placeholder="College" maxLength={30} />
      <TimeStepper label="Starts" value={draft.startTime} onChange={(v) => v && setDraft({ ...draft, startTime: v })} />
      <TimeStepper label="Ends" value={draft.endTime} onChange={(v) => v && setDraft({ ...draft, endTime: v })} />
      <Body size={13} weight="heavy">Days</Body>
      <WeekdayPicker value={draft.weekdays} onChange={(w) => setDraft({ ...draft, weekdays: w })} />
      {bad ? <Body size={12} color={colors.accent}>{bad}</Body> : null}
    </Sheet>
  );
}

/** Your stickers: tap one to tag a season or remove it. */
function StickersSection() {
  const { stickers, stickerLinks, tagSticker, removeSticker, addSticker } = useApp();
  const { toast, confirm } = useFeedback();
  const [picked, setPicked] = useState<Sticker | null>(null);
  const [adding, setAdding] = useState(false);
  const current = picked ? stickers.find((x) => x.id === picked.id) ?? null : null;

  async function run(work: () => Promise<void>) {
    try { await work(); } catch (e) { toast(isOfflineError(e) ? OFFLINE_STICKERS : friendlyError(e, 'Something went wrong.')); }
  }

  async function fromPhone() {
    setAdding(true);
    await run(async () => {
      const saved = await addFromPhone(null);
      for (const st of saved) await addSticker(st);
      if (saved.length) toast(`Added ${saved.length} sticker${saved.length > 1 ? 's' : ''}`);
    });
    setAdding(false);
  }

  async function remove(st: Sticker) {
    const ok = await confirm({ title: 'Remove this sticker?', message: 'It is deleted from your account for good.', confirmLabel: 'Remove', destructive: true });
    if (ok) await run(async () => { await removeSticker(st); setPicked(null); toast('Sticker removed'); });
  }

  return (
    <View style={{ gap: 6, marginTop: 4 }}>
      <Body size={12} weight="heavy" color={NIGHT.kicker}>STICKERS</Body>
      <Body size={12} weight="heavy" color={NIGHT.sub}>One shows up each day on Home and in History. Season-tagged ones get first pick.</Body>
      {stickers.length ? (
        <View style={s.stickerGrid}>
          {stickers.map((st, i) => (
            <Pressable key={st.id} onPress={() => setPicked(current?.id === st.id ? null : st)} accessibilityRole="button"
              accessibilityState={{ selected: current?.id === st.id }} accessibilityLabel={st.title ?? 'Sticker'}
              style={[s.stickerCell, current?.id === st.id && s.stickerPicked]}>
              <StickerSlot label={st.title ?? 'Sticker'} size={72} tint={colors.soft} tilt={i % 2 ? -4 : 4} uri={stickerLinks[st.path]} cacheKey={st.id} />
              {st.season ? <Body size={11} weight="heavy" color={NIGHT.kicker}>Season {st.season}</Body> : null}
            </Pressable>
          ))}
        </View>
      ) : <View style={s.group}><Body size={14} weight="heavy" color={NIGHT.text} style={{ paddingVertical: 12 }}>No stickers yet. Add images from your phone, or search free ones.</Body></View>}

      {current ? (
        <Card bg={colors.lilac}>
          <Body weight="heavy" numberOfLines={1}>{current.title ?? 'Sticker'}</Body>
          <Body size={12} color={onPastel.lilac}>{current.creator ? `by ${current.creator} · ` : ''}{licenseLabel(current.license)}</Body>
          <Body size={13} weight="heavy">Season tag</Body>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {[null, ...Array.from({ length: MAX_SEASON }, (_, i) => i + 1)].map((n) => {
              const on = current.season === n;
              return (
                <Pressable key={n ?? 'none'} onPress={() => run(async () => { await tagSticker(current, n); toast(n ? `Tagged for season ${n}` : 'Season tag cleared'); })}
                  accessibilityRole="radio" accessibilityState={{ checked: on }} style={[s.chip, on && { backgroundColor: colors.ink }]}>
                  <Body size={13} weight="heavy" color={on ? '#fff' : colors.ink}>{n === null ? 'None' : n}</Body>
                </Pressable>
              );
            })}
          </ScrollView>
          <Button title="Remove sticker" kind="soft" onPress={() => remove(current)} />
        </Card>
      ) : null}
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Button title={adding ? 'Adding…' : 'Add from my phone'} kind="accent" style={{ flex: 1 }} onPress={fromPhone} disabled={adding} />
        <Button title="Find free stickers" kind="soft" style={{ flex: 1, backgroundColor: NIGHT.card }} onPress={() => router.push('/stickers')} textColor={NIGHT.text} />
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  switch: { width: 50, height: 30, borderRadius: 15, justifyContent: 'center' },
  knob: { position: 'absolute', width: 24, height: 24, borderRadius: 12, backgroundColor: '#fff' },
  pad: { padding: 20, gap: 8 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: NIGHT.card, alignItems: 'center', justifyContent: 'center' },
  group: { backgroundColor: NIGHT.card, borderRadius: 22, paddingHorizontal: 14, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8, paddingHorizontal: 12, backgroundColor: colors.soft, borderRadius: 14 },
  stickerGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 14, paddingVertical: 6 },
  stickerCell: { alignItems: 'center', gap: 6, padding: 6, borderRadius: 18, borderWidth: 2, borderColor: 'transparent' },
  stickerPicked: { borderColor: NIGHT.kicker },
  chip: { minHeight: 40, minWidth: 44, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.soft },
});
