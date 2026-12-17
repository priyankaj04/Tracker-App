// Recaps, styled after the Season finale (mockup 17).
//   /recap               last week (Mon–Sun), light: a smaller cousin of the finale
//   /recap?kind=season   the season so far, dark navy like the mockup
// Numbers come from src/logic/recap.ts. "Share recap" uses Android's share sheet (text only).
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useFeedback } from '../src/components/feedback';
import { Pressable, ScrollView, Share, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackIcon } from '../src/components/screen';
import { Body, Display, StickerSlot } from '../src/components/ui';
import * as api from '../src/data/api';
import { MONTH_SHORT, WEEKDAY_SHORT, dayKey, daysBetween, nowMinutes, parseDay } from '../src/lib/time';
import type { DayPlan } from '../src/lib/types';
import { episodeNumber } from '../src/logic/episode';
import { highlights, recapNumbers, recapWeek } from '../src/logic/recap';
import { seasonInfo, totalCups } from '../src/logic/rewards';
import { seasonStart } from '../src/logic/stats';
import { useApp } from '../src/state/AppData';
import { useStickerOfDay } from '../src/state/useStickerOfDay';
import { colors, onPastel } from '../src/theme';

const MONTHS = (a: string, b: string) => {
  const x = MONTH_SHORT[parseDay(a).getMonth()].toUpperCase(); const y = MONTH_SHORT[parseDay(b).getMonth()].toUpperCase();
  return x === y ? x : `${x}–${y}`;
};
const dayName = (d: string) => `${WEEKDAY_SHORT[parseDay(d).getDay()]} ${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`;

export default function Recap() {
  const { kind } = useLocalSearchParams<{ kind?: string }>();
  const season = kind === 'season';
  const { logs, habitsById, profile } = useApp();
  const sticker = useStickerOfDay(dayKey());
  const today = dayKey();
  const [plans, setPlans] = useState<DayPlan[]>([]);

  const range = useMemo(() => {
    if (season) return { from: seasonStart(logs, today), to: today };
    return recapWeek(today, new Date().getDay() === 0 && nowMinutes() >= 18 * 60);
  }, [season, logs, today]);

  useFocusEffect(useCallback(() => {
    let alive = true;
    api.fetchRecentPlans(Math.min(api.HISTORY_DAYS, daysBetween(range.from, today) + 1)).then((p) => { if (alive) setPlans(p); }).catch(() => {});
    return () => { alive = false; };
  }, [range.from, today]));

  const n = useMemo(() => recapNumbers(logs, plans, habitsById, range.from, range.to), [logs, plans, habitsById, range]);
  const firstDay = useMemo(() => [...logs].sort((a, b) => a.logDate.localeCompare(b.logDate))[0]?.logDate ?? today, [logs, today]);
  const hl = useMemo(() => highlights(logs, habitsById, range.from, range.to, (d) => episodeNumber(firstDay, d)), [logs, habitsById, range, firstDay]);
  const seasonNo = seasonInfo(totalCups(logs)).season;
  const { celebrate } = useFeedback();
  const cheered = useRef(false);
  useEffect(() => {
    if (!season && plans.length && n.daysShowedUp >= 5 && !cheered.current) { cheered.current = true; celebrate('cheer'); }
  }, [season, plans.length, n.daysShowedUp, celebrate]);

  // Weight change in the range, from habits that log kg.
  const weight = useMemo(() => {
    const kgIds = new Set(Object.values(habitsById).filter((h) => h.unit === 'kg').map((h) => h.id));
    const w = logs.filter((l) => kgIds.has(l.habitId) && l.amount != null && l.logDate >= range.from && l.logDate <= range.to)
      .sort((a, b) => a.loggedAt.localeCompare(b.loggedAt));
    return w.length >= 2 ? Math.round((w[w.length - 1].amount! - w[0].amount!) * 10) / 10 : null;
  }, [logs, habitsById, range]);

  const name = profile?.displayName ?? 'You';
  const title = season
    ? (n.daysShowedUp >= 30 ? `The One Where ${name} Levelled Up` : `The One Where ${name} Got Going`)
    : `The One Where You Showed Up ${n.daysShowedUp} ${n.daysShowedUp === 1 ? 'Day' : 'Days'}`;
  const kicker = season ? `SEASON ${seasonNo} SO FAR · ${MONTHS(range.from, range.to)}` : `WEEK RECAP · ${parseDay(range.from).getDate()}–${parseDay(range.to).getDate()} ${MONTH_SHORT[parseDay(range.to).getMonth()].toUpperCase()}`;

  const tiles = [
    { value: String(n.daysShowedUp), label: 'days showed up', bg: colors.lilac },
    { value: `${n.hours} h`, label: 'of practice', bg: colors.blue },
    weight !== null
      ? { value: `${weight > 0 ? '+' : weight < 0 ? '−' : ''}${Math.abs(weight)} kg`, label: 'weight change', bg: colors.peach }
      : { value: n.showedUpPct === null ? '—' : `${n.showedUpPct}%`, label: 'of the plan done', bg: colors.peach },
    { value: n.cups.toLocaleString('en-IN'), label: 'cups earned', bg: colors.butter },
  ];
  const awards = [
    n.mvp ? { text: `MVP: ${n.mvp}`, bg: colors.butter } : null,
    n.comeback ? { text: `Comeback: ${n.comeback}`, bg: colors.blush } : null,
    n.bestDay ? { text: `Best day: ${dayName(n.bestDay.day)}`, bg: colors.mint } : null,
  ].filter(Boolean) as { text: string; bg: string }[];

  const dark = season;
  const ink = dark ? '#fff' : colors.ink;
  const panel = dark ? '#3A2F55' : '#fff';

  function share() {
    const lines = [title, kicker, '', `${n.daysShowedUp} days showed up · ${n.hours} h of practice · ${n.cups} cups`, ...hl, ...awards.map((a) => a.text)];
    void Share.share({ message: lines.join('\n') });
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: dark ? colors.ink : colors.bg }} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={{ padding: 20, gap: 12 }}>
        <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" accessibilityLabel="Back"
          style={[s.back, { backgroundColor: dark ? '#3A2F55' : colors.soft }]}>
          <BackIcon color={ink} />
        </Pressable>
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ flex: 1, gap: 6 }}>
            <Body size={12} weight="heavy" color={colors.accent}>{kicker}</Body>
            <Display size={season ? 34 : 30} style={{ color: ink, lineHeight: season ? 36 : 32 }}>{title}</Display>
          </View>
          <StickerSlot label={season ? 'Finale sticker' : 'Sticker'} size={season ? 96 : 84} tint={colors.butter} uri={sticker.uri} cacheKey={sticker.sticker?.id} tilt={8} radius={20} />
        </View>

        <View style={s.grid}>
          {tiles.map((t) => (
            <View key={t.label} style={[s.tile, { backgroundColor: t.bg }]}>
              <Display size={28} style={{ color: dark ? '#fff' : colors.ink, lineHeight: 30 }}>{t.value}</Display>
              <Body size={12} weight="heavy" color={onPastel.lilac}>{t.label}</Body>
            </View>
          ))}
        </View>

        <View style={[s.panel, { backgroundColor: panel }, !dark && s.line]}>
          <Display size={18} style={{ color: ink }}>{season ? 'Episode highlights' : 'Highlights'}</Display>
          {hl.length ? hl.map((h) => <Body key={h} size={13} weight="heavy" color={ink}>{h}</Body>)
            : <Body size={13} weight="bold" color={dark ? '#BBAFD0' : colors.mute}>{n.daysShowedUp ? 'Steady week. Milestones show up here when you hit them.' : 'A quiet one. Next week is a fresh episode.'}</Body>}
        </View>

        {awards.length ? (
          <View style={[s.panel, { backgroundColor: panel }, !dark && s.line]}>
            <Display size={18} style={{ color: ink }}>Awards</Display>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {awards.map((a) => <View key={a.text} style={[s.chip, { backgroundColor: a.bg }]}><Body size={12} weight="heavy">{a.text}</Body></View>)}
            </View>
          </View>
        ) : null}

        {!season ? (
          <Pressable onPress={() => router.replace({ pathname: '/recap', params: { kind: 'season' } })} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }}>
            <Body size={13} weight="heavy" color={colors.primary}>See the whole season so far</Body>
          </Pressable>
        ) : null}

        <View style={{ flexDirection: 'row', gap: 10, marginTop: 8 }}>
          <Pressable onPress={share} accessibilityRole="button" style={[s.btn, { borderWidth: 2, borderColor: ink }]}>
            <Body size={14} weight="heavy" color={ink}>Share recap</Body>
          </Pressable>
          <Pressable onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))} accessibilityRole="button" style={[s.btn, { backgroundColor: colors.accent }]}>
            <Body size={14} weight="heavy">{season ? 'Keep going' : 'On to this week'}</Body>
          </Pressable>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  back: { width: 44, height: 44, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  tile: { width: '48%', borderRadius: 18, paddingVertical: 10, paddingHorizontal: 12, gap: 2 },
  panel: { borderRadius: 20, padding: 14, gap: 6 },
  line: { borderWidth: 1.5, borderColor: colors.line },
  chip: { borderRadius: 99, paddingVertical: 5, paddingHorizontal: 10 },
  btn: { flex: 1, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
});
