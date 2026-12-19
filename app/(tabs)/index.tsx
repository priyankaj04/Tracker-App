// Home: what needs you, then today's lineup, steps today, then streak and stats.
// (Mockup 1 put the streak first; the owner chose "lineup first" in the Dec 2026 polish,
// so logging is visible without scrolling.)
import { MenuView, type MenuAction, type MenuComponentRef } from '@expo/ui/community/menu';
import { router } from 'expo-router';
import { useMemo, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { Sheet, useFeedback } from '../../src/components/feedback';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PressableScale, Body, Button, Card, CoachBadge, Display, Kicker, StickerSlot, Tag } from '../../src/components/ui';
import { addDays, dayKey, formatMinutes, nowMinutes, prettyDay } from '../../src/lib/time';
import { TabSpacer } from '../../src/components/screen';
import { episodeNumber, episodeTitle } from '../../src/logic/episode';
import { seasonInfo, totalCups } from '../../src/logic/rewards';
import { homeNotices, weekStrip, weightJourney, type Notice, type NoticeKind } from '../../src/logic/home';
import { bestStreak, currentStreak } from '../../src/logic/streaks';
import { showRecapCard } from '../../src/logic/recap';
import { useExtras } from '../../src/state/Extras';
import { useAuto } from '../../src/state/Auto';
import { guessHealthMap, stepsSummary } from '../../src/logic/auto';
import { Flame } from '../../src/components/flame';
import { CountUp, GrowBar, PopIn } from '../../src/components/motion';
import { tapHaptic } from '../../src/lib/effects';
import type { Habit, PlanItem } from '../../src/lib/types';
import { useApp } from '../../src/state/AppData';
import { useStickerOfDay } from '../../src/state/useStickerOfDay';
import { coaches, colors, fonts, onPastel, strong } from '../../src/theme';

export default function Home() {
  const { ready, error, profile, habits, habitsById, logs, todayPlan, todayItems, pending, refresh, addStarterHabits, checkin, savedDays, logHabit, deleteLog, saveTodayPlan, timer } = useApp();
  const { toast } = useFeedback();
  const today = dayKey();
  const { sticker, uri: stickerUri } = useStickerOfDay(today);
  const [menu, setMenu] = useState(false);
  const [pulling, setPulling] = useState(false); // pull-to-refresh spinner
  const { balance, todayMode } = useExtras();
  const { settings: autoSettings, available: autoAvailable, stepsToday, refreshSteps } = useAuto();
  // The check-in card shows in the morning (before noon) until you've checked in.
  const showCheckin = ready && !checkin && nowMinutes() < 12 * 60 && (todayPlan?.items.length ?? 0) > 0;

  // useMemo = only recalculate when the inputs change, not on every render.
  const stats = useMemo(() => {
    const todays = logs.filter((l) => l.logDate === today);
    const doneIds = new Set(todays.map((l) => l.habitId));
    const planned = todayItems.filter((i) => habitsById[i.habitId]);
    const doneCount = planned.filter((i) => doneIds.has(i.habitId)).length;
    const cups = totalCups(logs);
    const weekMinutes = logs
      .filter((l) => l.logDate > addDays(today, -7) && habitsById[l.habitId]?.unit === 'min')
      .reduce((sum, l) => sum + (l.amount ?? 0), 0);
    const firstDay = logs.length ? logs.map((l) => l.logDate).sort()[0] : today;
    return { todays, doneIds, planned, doneCount, cups, weekMinutes, firstDay };
  }, [logs, today, todayItems, habitsById]);

  const season = seasonInfo(stats.cups);
  const now = nowMinutes();
  const toConfirm = stats.planned.filter((i) => i.start + i.duration <= now && !stats.doneIds.has(i.habitId)).length;
  const streak = currentStreak(logs, undefined, today, savedDays);
  const name = profile?.displayName ?? 'You';
  const allDone = stats.planned.length > 0 && stats.doneCount === stats.planned.length;
  const title = episodeTitle(name, stats.todays, habitsById, allDone);
  const next = stats.planned.find((i) => !stats.doneIds.has(i.habitId));
  // Who speaks: Monica before the first log, then the next habit's own coach, Chandler once it's all done.
  const nextHabit = next ? habitsById[next.habitId] : undefined;
  const speaker = !stats.todays.length ? coaches.monica : allDone || !nextHabit ? coaches.chandler : coaches[nextHabit.coach];
  const coachLine = !stats.todays.length
    ? coaches.monica.nudge
    : allDone ? 'Everything planned is done. Bonus logs still earn cups.'
    : `${stats.planned.length - stats.doneCount} to go. Next up: ${nextHabit?.name ?? 'anything you like'}.`;

  // One tap on + for a tap-type habit logs it right here, with Undo in the toast.
  async function quickLog(habitId: string) {
    const entry = await logHabit({ habitId });
    toast(`${habitsById[habitId]?.name ?? 'Habit'} done · +${entry.cups} cups`, { undo: () => { void deleteLog(entry.id); } });
  }

  // "Skip today" from a row's menu: saves a new plan version without that habit (Undo puts it back).
  async function skipToday(habitId: string) {
    const before = todayPlan?.items ?? [];
    await saveTodayPlan(before.filter((i) => i.habitId !== habitId), 'user');
    toast(`${habitsById[habitId]?.name ?? 'Habit'} skipped today · streak is safe if you log anything`, { undo: () => { void saveTodayPlan(before, 'user'); } });
  }

  // A brand-new account has no habits yet: offer the starter cast.
  if (ready && habits.length === 0) {
    return (
      <SafeAreaView style={s.safe}>
        <ScrollView contentContainerStyle={s.pad}>
          <Kicker>SEASON 1 · EPISODE 1</Kicker>
          <Display size={34}>The One Where It All Begins</Display>
          <Card bg={colors.lilac}>
            <Body>Add your starter cast: gym, coding, learning, guitar, drawing, journaling and the rest. You can change everything later.</Body>
            <Button title="Add my habits" kind="accent" onPress={addStarterHabits} />
          </Card>
          {error ? <Body color={colors.primary}>{error}</Body> : null}
        </ScrollView>
      </SafeAreaView>
    );
  }

  // First load: grey shapes instead of zeros, so nothing looks wrong for a second.
  if (!ready) return <HomeSkeleton />;

  const notices = homeNotices({ checkin: showCheckin, toConfirm, recap: showRecapCard(new Date().getDay(), nowMinutes()), mode: todayMode });
  async function pull() { setPulling(true); await Promise.all([refresh(), refreshSteps()]); setPulling(false); }

  const strip = weekStrip(logs, today);
  const weight = weightJourney(logs, habits, today);
  const lastWeek = logs
    .filter((l) => l.logDate > addDays(today, -14) && l.logDate <= addDays(today, -7) && habitsById[l.habitId]?.unit === 'min')
    .reduce((sum, l) => sum + (l.amount ?? 0), 0);
  const weekDiff = (stats.weekMinutes - lastWeek) / 60;
  // The lineup shows the last thing you finished plus what's next; the rest is on the Plan tab.
  const lastDone = [...stats.planned].reverse().find((i) => stats.doneIds.has(i.habitId));
  const upcoming = stats.planned.filter((i) => !stats.doneIds.has(i.habitId));
  const lineup = [...(lastDone ? [lastDone] : []), ...upcoming].slice(0, 3);
  const more = stats.planned.length - lineup.length;
  const behind = next ? next.start + 60 < nowMinutes() : false;

  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad} refreshControl={<RefreshControl refreshing={pulling} onRefresh={pull} />}>
        <View style={s.topRow}>
          <Body size={14} weight="heavy" color={colors.mute}>{prettyDay(today)}</Body>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <Pressable onPress={() => router.push('/cafe')} style={s.cups} accessibilityRole="button" accessibilityLabel={`${balance} cups. Open the Café.`} hitSlop={12}>
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M4 8h13v5a6 6 0 0 1-6 6H10a6 6 0 0 1-6-6z" /><Path d="M17 10h1.5a2.5 2.5 0 0 1 0 5H17" /><Path d="M8 3v2M12 3v2" />
              </Svg>
              <CountUp value={balance} style={{ fontFamily: fonts.bodyHeavy, fontSize: 13, color: colors.ink }} />
            </Pressable>
            {/* Inbox: one tap, next to your menu. The dot counts habits waiting to be confirmed. */}
            <Pressable onPress={() => router.push('/inbox')} style={s.inbox} hitSlop={4} accessibilityRole="button"
              accessibilityLabel={toConfirm ? `Inbox: ${toConfirm} to confirm` : 'Inbox'}>
              <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round">
                <Path d="M4 13l2.5-7.5A2 2 0 0 1 8.4 4h7.2a2 2 0 0 1 1.9 1.5L20 13" /><Path d="M4 13v5a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-5h-5l-1 2h-4l-1-2z" />
              </Svg>
              {toConfirm ? <View style={s.badge}><Body size={10} weight="heavy" color="#fff">{toConfirm > 9 ? '9+' : toConfirm}</Body></View> : null}
            </Pressable>
            <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="Menu: habits, goals, café, settings and more" style={s.avatar} hitSlop={4}>
              <View style={s.initial}><Body size={14} weight="heavy">{name.slice(0, 1).toUpperCase()}</Body></View>
              {/* Three lines: says "this opens a menu". */}
              <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round"><Path d="M4 7h16M4 12h16M4 17h16" /></Svg>
            </Pressable>
          </View>
        </View>

        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Kicker>SEASON {season.season} · EPISODE {episodeNumber(stats.firstDay, today)}</Kicker>
            <Display size={26} style={{ lineHeight: 28, marginTop: 2 }}>{title}</Display>
          </View>
          <StickerSlot label="Sticker of the day" size={92} uri={stickerUri} cacheKey={sticker?.id} />
        </View>

        {pending > 0 ? <Body size={12} color={colors.mute}>{pending} change{pending > 1 ? 's' : ''} saved on this phone, waiting to sync</Body> : null}
        {error ? <Body size={12} color={colors.primary}>{error}</Body> : null}

        <NeedsYou notices={notices} />

        <View style={s.lineupHead}>
          <Display size={21}>Today&apos;s lineup</Display>
          {stats.planned.length ? <Body size={13} weight="heavy" color={colors.mute}>{stats.doneCount} of {stats.planned.length} done</Body> : null}
        </View>
        {lineup.map((item) => {
          const h = habitsById[item.habitId];
          const done = stats.doneIds.has(item.habitId);
          const minsLogged = stats.todays.filter((l) => l.habitId === h.id).reduce((m, l) => m + (l.durationSec ? l.durationSec / 60 : l.amount ?? 0), 0);
          return (
            <LineupRow key={item.habitId} item={item} h={h} done={done} minsLogged={minsLogged} timerBusy={timer !== null}
              onQuickLog={() => quickLog(h.id)} onSkip={() => skipToday(h.id)} />
          );
        })}
        {more > 0 ? (
          <Pressable onPress={() => router.navigate('/plan')} accessibilityRole="link" style={s.more}>
            <Body size={13} weight="heavy" color={colors.primary}>+ {more} more on your Plan</Body>
          </Pressable>
        ) : null}
        {stats.planned.length === 0 ? (
          <View style={s.empty}>
            <Body size={14} weight="heavy">Nothing planned today</Body>
            <Body size={12} weight="heavy" color={colors.mute}>{todayMode ? 'A mode is on, so the day is free. Any log still counts.' : 'Any log still counts. Or fit your habits into today.'}</Body>
            {!todayMode ? <Button title="Plan my day" kind="outline" onPress={() => router.navigate('/plan')} /> : null}
          </View>
        ) : null}

        <StepsCard
          connected={!!autoSettings.health?.on}
          available={autoAvailable.health}
          today={stepsToday}
          goalHabit={(() => {
            // The steps habit you picked in Automatic logging, or the one we'd guess.
            const picked = autoSettings.health?.steps;
            const id = picked === undefined ? guessHealthMap(habits).steps : picked ?? undefined;
            return id ? habitsById[id] : undefined;
          })()}
          onRefresh={refreshSteps}
        />

        <View style={s.streak}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
            <View style={s.flame}>
              <Flame streak={streak} size={34} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={s.streakNum}>{streak} <Text style={s.streakWord}>day streak</Text></Text>
              <Body size={13} weight="heavy" color={onPastel.lilac}>Best: {bestStreak(logs, undefined, savedDays)} days</Body>
            </View>
          </View>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {strip.map((d) => (
              <View key={d.day} style={{ flex: 1, alignItems: 'center' }}>
                <View style={[s.stripBar, { backgroundColor: d.state === 'done' ? colors.primary : d.state === 'today' ? colors.accent : colors.bg }]} />
                <Body size={11} weight="heavy" color={onPastel.lilac}>{d.label}</Body>
              </View>
            ))}
          </View>
          <View style={s.quote}><Body size={13} style={{ lineHeight: 18 }}><Body size={13} weight="heavy">{speaker.name}:</Body> {coachLine}</Body></View>
        </View>

        <View style={s.grid}>
          <View style={[s.tile, { backgroundColor: colors.butter }]}>
            <Body size={12} weight="heavy" color={onPastel.butter}>Season {season.season}</Body>
            <Display size={24} style={s.tileNum}>{season.into} / {season.needed}</Display>
            <GrowBar value={season.progress} color={colors.ink} track={colors.bg} height={6} style={{ marginTop: 6 }} />
          </View>
          <View style={[s.tile, { backgroundColor: colors.blue }]}>
            <Body size={12} weight="heavy" color={onPastel.blue}>This week</Body>
            <Display size={24} style={s.tileNum}>{(stats.weekMinutes / 60).toFixed(1)} hrs</Display>
            <Body size={12} weight="heavy" color={onPastel.blue}>{weekDiff >= 0 ? '+' : '−'}{Math.abs(weekDiff).toFixed(1)} vs last week</Body>
          </View>
        </View>
        <View style={s.grid}>
          <View style={[s.tile, { backgroundColor: colors.mint }]}>
            <Body size={12} weight="heavy" color={onPastel.mint}>Habits today</Body>
            <Display size={24} style={s.tileNum}>{stats.doneCount} of {stats.planned.length}</Display>
            <Body size={12} weight="heavy" color={onPastel.mint}>{allDone ? 'All done!' : behind ? 'A little behind' : 'On track'}</Body>
          </View>
          <View style={[s.tile, { backgroundColor: colors.peach }]}>
            <Body size={12} weight="heavy" color={onPastel.peach}>Weight journey</Body>
            <Display size={24} style={s.tileNum}>{weight ? `${weight.change > 0 ? '+' : weight.change < 0 ? '−' : ''}${Math.abs(weight.change)} kg` : '—'}</Display>
            <Body size={12} weight="heavy" color={onPastel.peach}>{weight ? `since ${weight.since}` : 'log your weight twice'}</Body>
          </View>
        </View>

        <TabSpacer />
      </ScrollView>

      <Sheet visible={menu} onClose={() => setMenu(false)} kicker={name.toUpperCase()} title="Backstage">
        {([
          ['Habits', 'Your cast: add, edit, move times', '/habits'],
          ['This week', 'Your weekly script and Monica’s changes', '/week'],
          ['The Café', `${balance} cups to spend · Break day pass`, '/cafe'],
          ['Goals', 'Where this is going, with predictions', '/goals'],
          ['Progress', 'Photos of your work and what your data says', '/progress'],
          ['Recap', 'Last week, and the season so far', '/recap'],
          ['Internship prep', 'Problems, projects, applications', '/internship'],
          ['History', 'Previously on… every day you showed up', '/history'],
          ['Settings', 'Your times, calendar, modes, stickers, sign out', '/settings'],
        ] as const).map(([t, sub, href]) => (
          <Pressable key={t} onPress={() => { setMenu(false); router.push(href); }} style={s.menuRow} accessibilityRole="button" accessibilityLabel={t}>
            <View style={{ flex: 1 }}>
              <Body size={15} weight="heavy">{t}</Body>
              <Body size={12} color={colors.mute}>{sub}</Body>
            </View>
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.mute} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
          </Pressable>
        ))}
      </Sheet>
    </SafeAreaView>
  );
}

/**
 * One row of Today's lineup. Tap the name to log with details, tap the round button to log
 * (or start the timer), hold the name for a menu: the phone's own Material menu, from @expo/ui.
 */
function LineupRow({ item, h, done, minsLogged, timerBusy, onQuickLog, onSkip }: {
  item: PlanItem; h: Habit; done: boolean; minsLogged: number; timerBusy: boolean; onQuickLog: () => void; onSkip: () => void;
}) {
  const menu = useRef<MenuComponentRef>(null);
  const openMenu = () => menu.current?.show(); // runs only on a long press
  const timed = h.logType === 'timer';
  const actions: MenuAction[] = [
    { id: 'details', title: 'Log with details' },
    { id: 'timer', title: 'Start a timer', attributes: { hidden: !timed || done || timerBusy } },
    { id: 'plan', title: 'Move on my Plan' },
    { id: 'progress', title: 'See progress' },
    { id: 'skip', title: 'Skip today', attributes: { hidden: done } },
  ];
  function pick(id: string) {
    if (id === 'details') router.push({ pathname: '/log/[habitId]', params: { habitId: h.id, mode: 'default' } });
    if (id === 'timer') router.push({ pathname: '/log/[habitId]', params: { habitId: h.id, mode: 'timer' } });
    if (id === 'plan') router.navigate('/plan');
    if (id === 'progress') router.push({ pathname: '/habit/[habitId]', params: { habitId: h.id } });
    if (id === 'skip') onSkip();
  }
  return (
    <View style={s.habit}>
      <Pressable onPress={() => router.push({ pathname: '/log/[habitId]', params: { habitId: h.id, mode: 'default' } })}
        onLongPress={openMenu} accessibilityHint="Hold for more: start a timer, move it, see progress, or skip today"
        accessibilityRole="button" accessibilityLabel={`Log ${h.name}`} style={s.habitMain}>
        <CoachBadge coach={h.coach} />
        <View style={{ flex: 1 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Body size={15} weight="heavy" color={done ? '#8A8099' : colors.ink} style={done ? s.struck : undefined}>{h.name}</Body>
            {item.mini ? <Tag bg={colors.butter}>MINI</Tag> : null}
          </View>
          <Body size={12} color={colors.mute}>
            {formatMinutes(item.start)} · {done && minsLogged ? `${Math.round(minsLogged)} ${h.unit === 'min' || timed ? 'min' : h.unit} logged`
              : item.mini && h.miniVersion ? h.miniVersion : `goal ${item.duration} min`}
          </Body>
        </View>
      </Pressable>
      {done ? (
        <PopIn>
          <View style={[s.round, { width: 36, height: 36, backgroundColor: colors.primary }]} accessibilityLabel="Done">
            <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round"><Path d="M5 12l5 5L19 7" /></Svg>
          </View>
        </PopIn>
      ) : (
        <PressableScale scaleTo={0.85} haptic="press"
          onPress={() => (h.logType === 'tap' ? onQuickLog() : router.push({ pathname: '/log/[habitId]', params: { habitId: h.id, mode: timed ? 'timer' : 'default' } }))}
          onLongPress={() => router.push({ pathname: '/log/[habitId]', params: { habitId: h.id, mode: 'default' } })}
          accessibilityRole="button" accessibilityLabel={timed ? `Start timer for ${h.name}` : h.logType === 'tap' ? `Done: ${h.name}` : `Log ${h.name}`}
          accessibilityHint={h.logType === 'tap' ? 'Logs it with one tap. Hold to add details.' : undefined} style={[s.round, { backgroundColor: colors.ink }]}>
          {timed
            ? <Svg width={16} height={16} viewBox="0 0 24 24" fill="#fff"><Path d="M7 4l13 8-13 8z" /></Svg>
            : <Svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="#fff" strokeWidth={3} strokeLinecap="round"><Path d="M12 5v14M5 12h14" /></Svg>}
        </PressableScale>
      )}
      {/* An invisible 1 px anchor: the menu drops down from the row's lower left corner. */}
      <MenuView ref={menu} actions={actions} onPressAction={(e) => pick(e.nativeEvent.event)} style={s.menuAnchor}>
        <View style={{ width: 1, height: 1 }} />
      </MenuView>
    </View>
  );
}

// Each kind of notice keeps its own pastel, and opens its own screen.
const NOTICE: Record<NoticeKind, { bg: string; ink: string; href: '/checkin' | '/inbox' | '/recap' | '/life' }> = {
  checkin: { bg: colors.butter, ink: onPastel.butter, href: '/checkin' },
  inbox: { bg: colors.mint, ink: onPastel.mint, href: '/inbox' },
  recap: { bg: colors.peach, ink: onPastel.peach, href: '/recap' },
  mode: { bg: colors.blue, ink: onPastel.blue, href: '/life' },
};

/**
 * Steps today, read live from Health Connect (all your apps and watch, added up).
 * Refreshes when the app comes to the front, on pull-to-refresh, or when you tap it.
 * The steps habit itself is logged with the full day's total the next morning.
 */
function StepsCard({ connected, available, today, goalHabit, onRefresh }: {
  connected: boolean; available: boolean; today: { steps: number; at: number } | null;
  goalHabit: Habit | undefined; onRefresh: () => Promise<void>;
}) {
  if (!available) return null; // Expo Go: Health Connect needs the installed app
  if (!connected) {
    return (
      <Pressable onPress={() => router.push('/auto')} style={[s.steps, { flexDirection: 'row', alignItems: 'center' }]} accessibilityRole="button" accessibilityLabel="See your steps here: connect Health Connect">
        <View style={{ flex: 1 }}>
          <Body size={12} weight="heavy" color={onPastel.blush}>Steps today</Body>
          <Body size={14} weight="heavy">Connect Health Connect to see your steps here</Body>
        </View>
        <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
      </Pressable>
    );
  }
  const sum = stepsSummary(today?.steps ?? 0, goalHabit?.goalAmount);
  const updated = today ? new Date(today.at) : null;
  const time = updated ? `${updated.getHours() % 12 || 12}:${String(updated.getMinutes()).padStart(2, '0')} ${updated.getHours() < 12 ? 'AM' : 'PM'}` : '';
  return (
    <Pressable
      onPress={() => { tapHaptic(); void onRefresh(); }}
      style={({ pressed }) => [s.steps, pressed && { opacity: 0.85 }]}
      accessibilityRole="button"
      accessibilityLabel={today ? `${sum.steps} steps today, goal ${sum.goal}. Tap to refresh.` : 'Steps today. Tap to load.'}
    >
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between' }}>
        <View>
          <Body size={12} weight="heavy" color={onPastel.blush}>Steps today</Body>
          {today ? <CountUp value={sum.steps} style={{ fontFamily: fonts.display, fontSize: 30, lineHeight: 34, color: colors.ink }} />
            : <Display size={30} style={{ lineHeight: 34 }}>—</Display>}
        </View>
        <Body size={12} weight="heavy" color={onPastel.blush} style={{ marginBottom: 6 }}>
          {!today ? 'Tap to load' : sum.reached ? 'Goal reached!' : `${sum.left.toLocaleString('en-IN')} to go`}
        </Body>
      </View>
      <GrowBar value={sum.progress} color={strong.blush} track={colors.bg} height={8} />
      <Body size={11} weight="heavy" color={onPastel.blush}>
        Goal {sum.goal.toLocaleString('en-IN')}{goalHabit ? ` · ${goalHabit.name}` : ''}{time ? ` · from Health Connect, ${time}` : ''}
      </Body>
    </Pressable>
  );
}

/**
 * "Needs you": the most urgent notice, with the rest behind "+N more".
 * One row instead of a stack of banners, so the lineup stays near the top.
 */
function NeedsYou({ notices }: { notices: Notice[] }) {
  const [open, setOpen] = useState(false);
  if (!notices.length) return null;
  const shown = open ? notices : notices.slice(0, 1);
  return (
    <View style={{ gap: 6 }}>
      {shown.map((n) => (
        <Pressable key={n.kind} onPress={() => router.push(NOTICE[n.kind].href)} accessibilityRole="button" accessibilityLabel={`${n.title}. ${n.sub}`}
          style={[s.note, { backgroundColor: NOTICE[n.kind].bg }]}>
          <View style={{ flex: 1 }}>
            <Body size={14} weight="heavy">{n.title}</Body>
            <Body size={12} weight="heavy" color={NOTICE[n.kind].ink}>{n.sub}</Body>
          </View>
          <Svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><Path d="M9 6l6 6-6 6" /></Svg>
        </Pressable>
      ))}
      {notices.length > 1 ? (
        <Pressable onPress={() => setOpen(!open)} accessibilityRole="button" accessibilityState={{ expanded: open }} style={s.moreNotes}>
          <Body size={12} weight="heavy" color={colors.primary}>{open ? 'Show less' : `+${notices.length - 1} more for today`}</Body>
        </Pressable>
      ) : null}
    </View>
  );
}

/** Grey shapes in the places the real cards will appear, while the first load runs. */
function HomeSkeleton() {
  const block = (h: number, w: number | `${number}%` = '100%', r = 18) => <View style={{ height: h, width: w, borderRadius: r, backgroundColor: colors.soft }} />;
  return (
    <SafeAreaView style={s.safe} edges={['top']}>
      <View style={s.pad} accessible accessibilityLabel="Loading your day">
        <View style={s.topRow}>{block(16, 110, 8)}{block(32, 120, 16)}</View>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ flex: 1, gap: 8 }}>{block(12, 140, 6)}{block(52, '90%', 12)}</View>
          {block(92, 92, 22)}
        </View>
        {block(22, 150, 8)}
        {block(62)}{block(62)}{block(62)}
        {block(150, '100%', 24)}
      </View>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.bg },
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  cups: { flexDirection: 'row', alignItems: 'center', gap: 5, backgroundColor: colors.butter, borderRadius: 99, paddingVertical: 5, paddingHorizontal: 10 },
  avatar: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 40, paddingLeft: 2, paddingRight: 8, borderRadius: 20, backgroundColor: colors.soft },
  inbox: { width: 40, height: 40, borderRadius: 20, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -2, right: -2, minWidth: 18, height: 18, borderRadius: 9, paddingHorizontal: 4, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  initial: { width: 36, height: 36, borderRadius: 18, backgroundColor: colors.lilac, alignItems: 'center', justifyContent: 'center' },
  streak: { backgroundColor: colors.lilac, borderRadius: 24, paddingVertical: 16, paddingHorizontal: 18, gap: 10 },
  flame: { width: 62, height: 62, borderRadius: 20, backgroundColor: colors.bg, alignItems: 'center', justifyContent: 'center' },
  streakNum: { fontFamily: fonts.display, fontSize: 40, lineHeight: 42, color: colors.ink },
  streakWord: { fontFamily: fonts.display, fontSize: 20 },
  stripBar: { alignSelf: 'stretch', height: 8, borderRadius: 4, marginBottom: 3 },
  quote: { backgroundColor: colors.bg, borderRadius: 14, paddingHorizontal: 12, paddingVertical: 8 },
  grid: { flexDirection: 'row', gap: 10 },
  steps: { backgroundColor: colors.blush, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14, gap: 6, minHeight: 56 },
  tile: { flex: 1, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  tileNum: { lineHeight: 28 },
  empty: { backgroundColor: colors.soft, borderRadius: 18, padding: 14, gap: 6 },
  lineupHead: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', marginTop: 2 },
  habit: { flexDirection: 'row', alignItems: 'center', gap: 12, backgroundColor: colors.card, borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, paddingVertical: 9, paddingLeft: 12, paddingRight: 10 },
  habitMain: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  struck: { textDecorationLine: 'line-through' },
  round: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  note: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, paddingVertical: 10, paddingHorizontal: 14, minHeight: 56 },
  moreNotes: { minHeight: 36, justifyContent: 'center', alignSelf: 'flex-start', paddingHorizontal: 4 },
  menuAnchor: { position: 'absolute', left: 24, bottom: 4 },
  more: { minHeight: 44, justifyContent: 'center', alignItems: 'center' },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 60, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 18, paddingHorizontal: 14 },
});
