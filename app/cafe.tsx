// The Café (mockup 4): spend cups on treats you set yourself, or on a Break day pass
// that saves one missed day of your streak. Badges ("episodes") show below.
// Opened from the cups pill on Home.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { G, Path, Rect } from 'react-native-svg';
import { Sheet, useFeedback, useEdited } from '../src/components/feedback';
import { Field } from '../src/components/inputs';
import { BackIcon } from '../src/components/screen';
import { Body, Button, Display, PressableScale } from '../src/components/ui';
import { MONTH_SHORT, WEEKDAY_SHORT, dayKey, parseDay } from '../src/lib/time';
import type { Reward } from '../src/lib/types';
import { BREAK_PASS_COST, badges, cupsThisWeek } from '../src/logic/cafe';
import { useApp } from '../src/state/AppData';
import { useExtras } from '../src/state/Extras';
import { colors, fonts, onPastel } from '../src/theme';
import { CountUp, PopIn } from '../src/components/motion';

// Treat cards take turns through these pastels (kicker colour on each).
const TREAT_TONES = [
  { bg: colors.mint, kicker: onPastel.mint }, { bg: colors.blue, kicker: onPastel.blue },
  { bg: colors.butter, kicker: onPastel.butter }, { bg: colors.blush, kicker: onPastel.blush },
];
const BADGE_TONES = [
  { bg: colors.mint, ring: '#3FA67A' }, { bg: colors.butter, ring: '#C9A227' },
  { bg: colors.lilac, ring: '#8E76D6' }, { bg: colors.blue, ring: '#5D8FCB' },
];
const niceDay = (d: string) => `${WEEKDAY_SHORT[parseDay(d).getDay()]} ${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`;

export default function Cafe() {
  const { logs, habits } = useApp();
  const { balance, rewards, buy, buyBreakPass, passDay, addReward, removeReward, dayCounts, missing } = useExtras();
  const { toast, confirm, celebrate } = useFeedback();
  const [adding, setAdding] = useState(false);
  const week = cupsThisWeek(logs, dayKey());
  const earnedBadges = useMemo(() => badges(dayCounts, habits), [dayCounts, habits]);

  async function onPass() {
    if (!passDay) { toast('No missed day in the last week to save'); return; }
    if (balance < BREAK_PASS_COST) { toast(`${BREAK_PASS_COST - balance} more cups for a pass`); return; }
    const ok = await confirm({
      title: `Save ${niceDay(passDay)}?`,
      message: `Spends ${BREAK_PASS_COST} cups. That day counts as showed up, so your streak runs through it.`,
      confirmLabel: `Use ${BREAK_PASS_COST} cups`,
    });
    if (!ok) return;
    const day = await buyBreakPass();
    if (day) { celebrate('coin'); toast(`${niceDay(day)} saved · −${BREAK_PASS_COST} cups`); }
  }

  async function onTreat(r: Reward) {
    if (balance < r.cost) { toast(`${r.cost - balance} more cups for ${r.name}`); return; }
    const ok = await confirm({ title: `Treat yourself to ${r.name}?`, message: `Spends ${r.cost} cups. You earned this.`, confirmLabel: `Use ${r.cost} cups` });
    if (!ok) return;
    if (await buy(r)) { celebrate('cheer'); toast(`Enjoy ${r.name} · −${r.cost} cups`); }
  }

  async function onRemove(r: Reward) {
    const ok = await confirm({ title: `Take ${r.name} off the menu?`, message: 'Cups you already spent on it stay spent.', confirmLabel: 'Remove', destructive: true });
    if (!ok) return;
    await removeReward(r.id);
    toast(`${r.name} removed`);
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.peach }} edges={['top']}>
      <ScrollView style={{ backgroundColor: colors.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
        <View style={s.hero}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
              <BackIcon />
            </Pressable>
            <Body size={12} weight="heavy" color={onPastel.peach}>THE CAFÉ · REWARDS</Body>
          </View>
          <Display size={30} style={{ lineHeight: 32 }}>Spend your cups</Display>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: 8 }}>
            <View>
              <CountUp value={balance} style={{ fontFamily: fonts.display, fontSize: 46, lineHeight: 50, color: colors.ink }} />
              <Body size={13} weight="heavy" color={onPastel.peach}>cups · +{week} this week</Body>
            </View>
            <Couch />
          </View>
        </View>

        <View style={{ paddingTop: 16, paddingHorizontal: 20, gap: 12 }}>
          {missing ? (
            <View style={s.warn}><Body size={13} weight="heavy" color={onPastel.peach}>Run supabase/migrations/3_more.sql in Supabase to save café purchases.</Body></View>
          ) : null}
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
            <Display size={21}>On the menu</Display>
            <Pressable onPress={() => setAdding(true)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
              <Body size={13} weight="heavy" color={colors.primary}>+ Add your own treat</Body>
            </Pressable>
          </View>

          <View style={s.grid}>
            <MenuCard kicker="STREAK SAVER" kickerColor={onPastel.lilac} bg={colors.lilac} name="Break day pass" cost={BREAK_PASS_COST} balance={balance}
              note={passDay ? `Saves ${niceDay(passDay)}` : 'No missed day to save'} onPress={onPass} />
            {rewards.map((r, i) => {
              const tone = TREAT_TONES[i % TREAT_TONES.length];
              return (
                <MenuCard key={r.id} kicker="REAL TREAT · SET BY YOU" kickerColor={tone.kicker} bg={tone.bg} name={r.name} cost={r.cost} balance={balance}
                  onPress={() => onTreat(r)} onLongPress={() => onRemove(r)} />
              );
            })}
          </View>
          {rewards.length ? <Body size={12} weight="bold" color={colors.mute}>Hold a treat to take it off the menu.</Body> : null}

          <Display size={21} style={{ marginTop: 4 }}>Episodes you’ve earned</Display>
          {earnedBadges.length === 0 ? (
            <Body size={13} weight="bold" color={colors.mute}>Log a habit on 7 different days to earn your first episode.</Body>
          ) : (
            <View style={s.badges}>
              {earnedBadges.map((b, i) => {
                const tone = BADGE_TONES[i % BADGE_TONES.length];
                return (
                  <PopIn key={`${b.habitId}-${b.step}`} delay={i * 80}><View style={s.badge} accessible accessibilityLabel={b.earned ? b.title : `Next: ${b.title}, ${b.step - b.days} days to go`}>
                    <View style={[s.medal, b.earned ? { backgroundColor: tone.bg, borderColor: tone.ring } : { backgroundColor: colors.soft, borderColor: '#B9AFC6' }]}>
                      <Display size={18} style={{ color: b.earned ? colors.ink : '#8A8099' }}>{b.earned ? String(b.step) : '?'}</Display>
                    </View>
                    <Body size={11} weight="heavy" color={b.earned ? colors.ink : colors.mute} style={{ textAlign: 'center', lineHeight: 14 }}>{b.title}</Body>
                    {!b.earned ? <Body size={11} weight="bold" color={colors.mute}>{b.step - b.days} days to go</Body> : null}
                  </View></PopIn>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>
      <AddTreat open={adding} onClose={() => setAdding(false)} onAdd={async (name, cost) => { await addReward(name, cost); setAdding(false); toast(`${name} is on the menu`); }} />
    </SafeAreaView>
  );
}

function MenuCard({ kicker, kickerColor, bg, name, cost, balance, note, onPress, onLongPress }: {
  kicker: string; kickerColor: string; bg: string; name: string; cost: number; balance: number; note?: string;
  onPress: () => void; onLongPress?: () => void;
}) {
  const short = balance < cost;
  return (
    <PressableScale onPress={onPress} onLongPress={onLongPress} accessibilityRole="button" haptic={short ? 'tap' : 'press'}
      accessibilityLabel={`${name}, ${cost} cups${short ? `, ${cost - balance} more cups needed` : ''}`}
      style={[s.menu, { backgroundColor: short ? colors.soft : bg }]}>
      <Body size={11} weight="heavy" color={short ? colors.mute : kickerColor}>{kicker}</Body>
      <Body size={15} weight="heavy" style={{ lineHeight: 18 }}>{name}</Body>
      {note ? <Body size={12} weight="bold" color={colors.mute}>{note}</Body> : null}
      <View style={{ flex: 1 }} />
      {short ? (
        <>
          <View style={s.track}><View style={[s.fill, { width: `${Math.round((balance / cost) * 100)}%` }]} /></View>
          <Body size={12} weight="heavy" color={colors.mute}>{cost - balance} more cups</Body>
        </>
      ) : (
        <View style={s.price}><Body size={13} weight="heavy" color="#fff">{cost} cups</Body></View>
      )}
    </PressableScale>
  );
}

function AddTreatInner({ onClose, onAdd }: { onClose: () => void; onAdd: (name: string, cost: number) => Promise<void> }) {
  const [name, setName] = useState('');
  const [cost, setCost] = useState('300');
  const n = Math.round(Number(cost));
  const valid = name.trim().length > 0 && n >= 1 && n <= 100000;
  const dirty = useEdited([name, cost]);
  return (
    <Sheet visible dirty={dirty} onClose={onClose} kicker="ON THE MENU" title="Add your own treat"
      footer={<Button title="Add to the menu" kind="accent" disabled={!valid} onPress={() => onAdd(name.trim(), n)} />}>
      <Field label="What’s the treat?" value={name} onChange={setName} placeholder="New guitar strings" maxLength={40} />
      <Field label="Price in cups" value={cost} onChange={(v) => setCost(v.replace(/[^0-9]/g, ''))} numeric maxLength={6} />
      <Body size={13} weight="bold" color={colors.mute}>A normal day earns about 10 to 20 cups. 300 cups is roughly three weeks.</Body>
    </Sheet>
  );
}
function AddTreat(props: { open: boolean } & Parameters<typeof AddTreatInner>[0]) {
  return props.open ? <AddTreatInner {...props} /> : null;
}

/** The orange café couch from the mockup, with a cup on the backrest. */
function Couch() {
  return (
    <Svg width={160} height={86} viewBox="0 0 160 86" accessibilityLabel="Orange café couch">
      <Rect x={22} y={8} width={116} height={42} rx={14} fill="#E8774A" stroke="#B9532A" strokeWidth={2} />
      <Rect x={6} y={30} width={30} height={40} rx={12} fill="#E8774A" stroke="#B9532A" strokeWidth={2} />
      <Rect x={124} y={30} width={30} height={40} rx={12} fill="#E8774A" stroke="#B9532A" strokeWidth={2} />
      <Rect x={30} y={44} width={100} height={24} rx={8} fill="#F28C5E" stroke="#B9532A" strokeWidth={2} />
      <Path d="M80 46v20" stroke="#B9532A" strokeWidth={2} />
      <Rect x={14} y={70} width={6} height={12} rx={2} fill={onPastel.peach} />
      <Rect x={140} y={70} width={6} height={12} rx={2} fill={onPastel.peach} />
      <G transform="translate(96 16)">
        <Path d="M0 4h14v6a6 6 0 0 1-6 6H6a6 6 0 0 1-6-6z" fill="#FFFBF5" stroke="#2B2340" strokeWidth={1.6} />
        <Path d="M14 6h2a2.5 2.5 0 0 1 0 5h-2" fill="none" stroke="#2B2340" strokeWidth={1.6} />
      </G>
    </Svg>
  );
}

const s = StyleSheet.create({
  hero: { backgroundColor: colors.peach, paddingTop: 12, paddingHorizontal: 20, paddingBottom: 18, borderBottomLeftRadius: 32, borderBottomRightRadius: 32, gap: 8 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: 'rgba(255,251,245,0.6)', alignItems: 'center', justifyContent: 'center' },
  warn: { backgroundColor: colors.peach, borderRadius: 14, padding: 12 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  menu: { width: '48.5%', minHeight: 128, borderRadius: 20, padding: 12, gap: 6 },
  price: { height: 40, borderRadius: 12, backgroundColor: colors.ink, alignItems: 'center', justifyContent: 'center' },
  track: { height: 6, borderRadius: 3, backgroundColor: colors.border, overflow: 'hidden' },
  fill: { height: 6, borderRadius: 3, backgroundColor: colors.accent },
  badges: { flexDirection: 'row', flexWrap: 'wrap', rowGap: 14, justifyContent: 'space-around' },
  badge: { width: 110, alignItems: 'center', gap: 6, paddingHorizontal: 4 },
  medal: { width: 60, height: 60, borderRadius: 30, borderWidth: 3, borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center' },
});
