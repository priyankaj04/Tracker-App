// "Log it for me": turn automatic sources on and off, and pick which habit
// Health Connect data goes to. Everything found is logged straight away; the
// Inbox lists it with Undo. Opened from Settings and from the Inbox chips.
import { isRunningInExpoGo } from 'expo';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Sheet, useFeedback } from '../src/components/feedback';
import { Switch } from '../src/components/inputs';
import { BackHeader, Panel, Screen } from '../src/components/screen';
import { Body, Button } from '../src/components/ui';
import { NeedsInstalledApp, openHealthSettings } from '../src/data/auto';
import type { HealthKind } from '../src/logic/auto';
import type { AutoSource } from '../src/logic/auto';
import { useApp } from '../src/state/AppData';
import { useAuto } from '../src/state/Auto';
import { coaches, colors, onPastel } from '../src/theme';

const SOURCES: { id: AutoSource; name: string; what: string; bg: string; ink: string }[] = [
  { id: 'health', name: 'Health Connect', what: 'Workouts, steps, sleep and weight from your phone and watch apps.', bg: colors.mint, ink: onPastel.mint },
  { id: 'sms', name: 'Bank SMS', what: 'Payment messages from your bank become expenses. Other messages are skipped.', bg: colors.peach, ink: onPastel.peach },
  { id: 'gmail', name: 'Gmail receipts', what: 'Receipt and bill emails become expenses. Only the subject and preview are read.', bg: colors.blush, ink: onPastel.blush },
];
const KINDS: { kind: HealthKind; label: string }[] = [
  { kind: 'exercise', label: 'Workouts' }, { kind: 'steps', label: 'Steps' }, { kind: 'sleep', label: 'Sleep' }, { kind: 'weight', label: 'Weight' },
];
const ago = (ms: number) => {
  const m = Math.round((Date.now() - ms) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.round(m / 60)} h ago`;
};

export default function AutoScreen() {
  const { habits, habitsById } = useApp();
  const { settings, available, connect, disconnect, setHealthHabit, syncNow, syncing, lastSync, lastError } = useAuto();
  const { toast, confirm, celebrate } = useFeedback();
  const [picking, setPicking] = useState<HealthKind | null>(null);
  const expoGo = isRunningInExpoGo();

  async function toggle(id: AutoSource) {
    const on = !!settings[id]?.on;
    try {
      if (on) {
        const ok = await confirm({ title: `Turn off ${SOURCES.find((x) => x.id === id)!.name}?`, message: 'What it already added stays. Nothing new is added.', confirmLabel: 'Turn off' });
        if (!ok) return;
        await disconnect(id);
        toast('Turned off');
        return;
      }
      const msg = await connect(id);
      celebrate('pop');
      toast(msg);
      const n = await syncNow();
      if (n > 0) { celebrate('done'); toast(`Added ${n} automatically · see Inbox to undo`); }
    } catch (e) {
      if (e instanceof NeedsInstalledApp) toast('Needs the installed app, not Expo Go');
      else toast(e instanceof Error ? e.message : 'Could not connect');
    }
  }

  async function sync() {
    const n = await syncNow();
    if (n > 0) celebrate('done');
    toast(n > 0 ? `Added ${n} automatically` : 'Nothing new');
  }

  const health = settings.health;
  return (
    <Screen>
      <BackHeader kicker="AUTOMATIC LOGGING" title="Log it for me" />

      {expoGo ? (
        <View style={[s.note, { backgroundColor: colors.butter }]}>
          <Body size={13} weight="heavy" color={onPastel.butter}>You’re in Expo Go. These three need the installed app (the APK from EAS). Everything else works here.</Body>
        </View>
      ) : null}

      {SOURCES.map((src) => {
        const on = !!settings[src.id]?.on;
        const ready = available[src.id];
        return (
          <Panel key={src.id} bg={src.bg} title={src.name} right={on ? 'on' : ready ? 'off' : 'needs the app'}>
            <Body size={13} weight="heavy" color={src.ink}>{src.what}</Body>
            {src.id === 'gmail' && on && settings.gmail?.email ? <Body size={12} weight="heavy" color={src.ink}>{settings.gmail.email}</Body> : null}
            <Pressable onPress={() => toggle(src.id)} accessibilityRole="switch" accessibilityState={{ checked: on, disabled: !ready }} style={s.row}>
              <Body size={14} weight="heavy" style={{ flex: 1 }}>{on ? 'On: logs automatically' : 'Turn on'}</Body>
              <Switch on={on} />
            </Pressable>
            {src.id === 'health' && on ? (
              <View style={{ gap: 4 }}>
                {KINDS.map(({ kind, label }) => {
                  const id = health?.[kind];
                  const h = id ? habitsById[id] : undefined;
                  return (
                    <Pressable key={kind} onPress={() => setPicking(kind)} accessibilityRole="button" accessibilityLabel={`${label} go to ${h?.name ?? 'nothing'}. Change.`} style={s.mapRow}>
                      <Body size={13} weight="heavy" color={src.ink} style={{ width: 80 }}>{label}</Body>
                      <View style={[s.chip, { backgroundColor: h ? coaches[h.coach].color : '#fff' }]}>
                        <Body size={13} weight="heavy">{h ? h.name : 'Skip'}</Body>
                      </View>
                    </Pressable>
                  );
                })}
                <Pressable onPress={openHealthSettings} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Body size={12} weight="heavy" color={colors.primary}>Open Health Connect permissions</Body>
                </Pressable>
              </View>
            ) : null}
          </Panel>
        );
      })}

      <Button title={syncing ? 'Checking…' : 'Check now'} kind="accent" disabled={syncing || !(settings.health?.on || settings.sms?.on || settings.gmail?.on)} onPress={sync} />
      <Body size={12} weight="bold" color={colors.mute} style={{ textAlign: 'center' }}>
        {lastSync ? `Last checked ${ago(lastSync)}. ` : ''}Checks run when you open the app.
      </Body>
      {lastError ? <Body size={12} weight="heavy" color="#A33A3A">{lastError}</Body> : null}

      <Panel title="What leaves your phone">
        <Body size={13} weight="bold" color={colors.mute}>
          Only what gets logged: the habit and minutes, or the amount, shop name and category of an expense, plus the message’s id so it’s never added twice. Message text, emails and health details stay on the phone.
        </Body>
      </Panel>

      {picking ? (
        <Sheet visible onClose={() => setPicking(null)} kicker="HEALTH CONNECT" title={`${KINDS.find((k) => k.kind === picking)!.label} go to…`}>
          {[...habits.map((h) => ({ id: h.id as string | null, name: h.name, bg: coaches[h.coach].color })), { id: null, name: 'Skip (don’t log)', bg: colors.soft }].map((o) => (
            <Pressable key={o.id ?? 'skip'} onPress={async () => {
              try { await setHealthHabit(picking, o.id); toast(`${KINDS.find((k) => k.kind === picking)!.label} → ${o.name}`); }
              catch { toast('Could not save. Run 3_auto.sql first.'); }
              setPicking(null);
            }} accessibilityRole="radio" accessibilityState={{ selected: (health?.[picking] ?? null) === o.id }}
              style={[s.pick, { backgroundColor: o.bg, borderColor: (health?.[picking] ?? null) === o.id ? colors.ink : 'transparent' }]}>
              <Body size={15} weight="heavy">{o.name}</Body>
            </Pressable>
          ))}
        </Sheet>
      ) : null}
    </Screen>
  );
}

const s = StyleSheet.create({
  note: { borderRadius: 16, padding: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52 },
  mapRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  chip: { flex: 1, minHeight: 40, borderRadius: 12, justifyContent: 'center', paddingHorizontal: 12 },
  pick: { minHeight: 52, borderRadius: 16, justifyContent: 'center', paddingHorizontal: 16, borderWidth: 2.5 },
});
