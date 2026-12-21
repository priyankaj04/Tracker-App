// Money tab (mockup 7 "Money tracker"): what's left this month, the pace,
// where it went, the savings goal and the latest entries.
// "+ Expense" / "+ Income" and tapping an entry open dialogs (src/components/money.tsx).
import { GrowBar } from '../../src/components/motion';
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Donut, GoalSheet, TxnSheet, categoryStyle } from '../../src/components/money';
import { Body, Button, Display, StickerSlot } from '../../src/components/ui';
import { MONTH_SHORT, addDays, dayKey, parseDay } from '../../src/lib/time';
import type { SavingsGoal, Transaction, TxnKind } from '../../src/lib/types';
import { CreditRow } from '../../src/components/credit';
import { creditSummary } from '../../src/logic/credit';
import { budgetRows, formatRupees, leftToSpend, monthKey, monthTotals, paceCheck, rachelMoneyLine, shortLabel } from '../../src/logic/money';
import { useMoney } from '../../src/state/Money';
import { useStickerOfDay } from '../../src/state/useStickerOfDay';
import { colors, onPastel } from '../../src/theme';
import { TabSpacer } from '../../src/components/screen';

const MONTH_LONG = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];

export default function Money() {
  const { txns, budgets, goals, credits, error, refresh } = useMoney();
  const today = dayKey();
  const { sticker, uri } = useStickerOfDay(today);
  const [txnOpen, setTxnOpen] = useState<{ kind: TxnKind; editing: Transaction | null } | null>(null);
  const [goalOpen, setGoalOpen] = useState<{ goal: SavingsGoal | null } | null>(null);
  const [pulling, setPulling] = useState(false);

  const month = monthKey(today);
  const totals = useMemo(() => monthTotals(txns, month), [txns, month]);
  const rows = useMemo(() => budgetRows(totals, budgets), [totals, budgets]);
  const budgetTotal = budgets.reduce((sum, b) => sum + b.amount, 0);
  const pace = paceCheck(totals.spent, budgetTotal, today);
  const maxCat = Math.max(1, ...totals.byCategory.map((c) => c.amount));
  const goal = goals[0] ?? null;
  const creditRows = useMemo(() => creditSummary(credits, today), [credits, today]);
  const creditThisMonth = creditRows.reduce((sum, r) => sum + r.usedThisMonth, 0);
  const [showAll, setShowAll] = useState(false);
  // This month first; "Show all" adds everything older too.
  const thisMonth = txns.filter((t) => monthKey(t.txnDate) === month);
  const recent = showAll ? txns : thisMonth.slice(0, 6);
  const hidden = txns.length - recent.length;

  const paceTitle = pace.status === 'over' ? 'Over budget' : pace.status === 'ahead' ? 'Spending fast' : pace.status === 'no budget' ? 'No budget yet' : 'On pace';
  const when = (d: string) => (d === today ? 'Today' : d === addDays(today, -1) ? 'Yesterday' : `${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`);

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}
        refreshControl={<RefreshControl refreshing={pulling} onRefresh={async () => { setPulling(true); await refresh(); setPulling(false); }} />}>
        <View>
          <Body size={12} weight="heavy" color={colors.primary}>MONEY · {MONTH_LONG[parseDay(today).getMonth()]}</Body>
          <Display size={30} style={{ lineHeight: 32, marginTop: 2 }}>
            {budgetTotal > 0 ? `${formatRupees(leftToSpend(totals.spent, budgetTotal))} left to spend` : `${formatRupees(totals.spent)} spent`}
          </Display>
        </View>

        {error ? (
          <View style={s.warn}>
            <Body size={13} weight="heavy">Money isn’t set up in your database yet.</Body>
            <Body size={12}>Run supabase/migrations/3_money.sql in the Supabase SQL Editor, then pull down to refresh.</Body>
          </View>
        ) : null}

        <View style={s.hero}>
          <Donut fraction={budgetTotal > 0 ? totals.spent / budgetTotal : 0} size={108} thickness={14} track={colors.bg}>
            <View style={s.donutHole}>
              <Display size={24} style={{ lineHeight: 24 }}>{budgetTotal > 0 ? `${pace.percent}%` : '—'}</Display>
              <Body size={11} weight="heavy" color={onPastel.mint}>spent</Body>
            </View>
          </Donut>
          <View style={{ flex: 1, paddingRight: 64 }}>
            <Display size={20} style={{ lineHeight: 24 }}>{paceTitle}</Display>
            <Body size={13} weight="heavy" color={onPastel.mint} style={{ lineHeight: 18 }}>
              {budgetTotal > 0 ? `${formatRupees(totals.spent)} of ${formatRupees(budgetTotal)}` : 'Tap “Where it went” to set budgets'}
            </Body>
            <Body size={13} weight="heavy" color={onPastel.mint} style={{ lineHeight: 18 }}>Day {pace.day} of {pace.daysInMonth}</Body>
          </View>
          <View style={s.sticker}>
            <StickerSlot label="Money sticker" size={76} tint={colors.bg} tilt={6} uri={uri} cacheKey={sticker?.id} radius={18} />
          </View>
        </View>

        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button title="+ Expense" kind="accent" style={s.half} onPress={() => setTxnOpen({ kind: 'expense', editing: null })} />
          <Button title="+ Income" kind="outline" style={s.half} onPress={() => setTxnOpen({ kind: 'income', editing: null })} />
        </View>

        <Pressable onPress={() => router.push('/budgets')} accessibilityRole="button" accessibilityLabel="Where it went. Tap to set budgets." style={s.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Display size={18}>Where it went</Display>
            <Body size={12} weight="heavy" color={colors.mute}>tap to set budgets</Body>
          </View>
          {totals.byCategory.length === 0 ? (
            <Body size={13} weight="heavy" color={colors.mute}>Nothing yet this month. Add your first expense above.</Body>
          ) : totals.byCategory.map((c) => (
            <View key={c.category} style={s.catRow}>
              <Body size={13} weight="heavy" style={{ width: 78 }} numberOfLines={1}>{c.category}</Body>
              <GrowBar value={c.amount / maxCat} color={categoryStyle(c.category).bar} track={colors.soft} height={12} style={{ flex: 1 }} />
              <Body size={13} weight="heavy" style={{ width: 66, textAlign: 'right' }}>{formatRupees(Math.round(c.amount))}</Body>
            </View>
          ))}
          <View style={s.coach}>
            <Body size={13} style={{ lineHeight: 18 }}><Body size={13} weight="heavy">Rachel:</Body> {rachelMoneyLine(totals, rows)}</Body>
          </View>
        </Pressable>

        <Pressable onPress={() => setGoalOpen({ goal })} accessibilityRole="button" accessibilityLabel={goal ? `Savings goal ${goal.name}` : 'Set a savings goal'} style={s.goal}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: 8 }}>
            <Body size={13} weight="heavy" style={{ flexShrink: 1 }} numberOfLines={1}>{goal ? `Savings goal: ${goal.name}` : 'Savings goal: tap to set one'}</Body>
            {goal ? <Body size={13} weight="heavy">{formatRupees(goal.saved)} / {formatRupees(goal.target)}</Body> : null}
          </View>
          <GrowBar value={goal && goal.target > 0 ? goal.saved / goal.target : 0} color={colors.ink} track={colors.bg} height={10} style={{ marginTop: 8 }} />
          <Body size={12} weight="heavy" color={onPastel.butter} style={{ marginTop: 6 }}>Every ₹500 saved also earns 10 cups</Body>
        </Pressable>

        <Pressable onPress={() => router.push('/credit')} accessibilityRole="button" accessibilityLabel="Pay later. Tap for what's due and the analysis." style={s.card}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Display size={18}>Pay later</Display>
            <Body size={12} weight="heavy" color={colors.mute}>tap for analysis</Body>
          </View>
          {creditRows.length === 0 ? (
            <Body size={13} weight="heavy" color={colors.mute}>LazyPay, Snapmint and Slice show up here from their SMS: what you used, what’s due, and if you paid.</Body>
          ) : creditRows.map((r) => <CreditRow key={r.provider} status={r} today={today} />)}
          {creditThisMonth > 0 ? (
            <Body size={12} weight="heavy" color={colors.mute}>{formatRupees(Math.round(creditThisMonth))} bought on credit this month (already in your spending)</Body>
          ) : null}
        </Pressable>

        <View style={{ gap: 6 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' }}>
            <Display size={18}>{showAll ? 'Every entry' : 'Latest'}</Display>
            {hidden > 0 || showAll ? (
              <Pressable onPress={() => setShowAll(!showAll)} accessibilityRole="button" style={{ minHeight: 44, justifyContent: 'center' }} hitSlop={6}>
                <Body size={13} weight="heavy" color={colors.primary}>{showAll ? 'Show less' : `Show all (${txns.length})`}</Body>
              </Pressable>
            ) : null}
          </View>
          {recent.length === 0 ? (
            <Body size={13} weight="heavy" color={colors.mute}>No entries this month yet. + Expense adds one in two taps.</Body>
          ) : null}
          {recent.map((t, i) => {
            const prevMonth = i > 0 ? monthKey(recent[i - 1].txnDate) : month;
            const header = showAll && monthKey(t.txnDate) !== prevMonth
              ? <Body key={`m-${t.id}`} size={12} weight="heavy" color={colors.mute} style={{ marginTop: 6 }}>{MONTH_LONG[parseDay(t.txnDate).getMonth()]} {parseDay(t.txnDate).getFullYear()}</Body>
              : null;
            const st = categoryStyle(t.category);
            return [header,
              <Pressable key={t.id} onPress={() => setTxnOpen({ kind: t.kind, editing: t })} style={s.txn} accessibilityRole="button"
                accessibilityLabel={`${t.note ?? t.category}, ${t.kind === 'expense' ? 'minus' : 'plus'} ${formatRupees(t.amount)}. Tap to edit.`}>
                <View style={[s.tile, { backgroundColor: t.kind === 'income' ? colors.mint : st.tile }]}><Body size={12} weight="heavy">{shortLabel(t.category)}</Body></View>
                <View style={{ flex: 1 }}>
                  <Body size={14} weight="heavy" numberOfLines={1}>{t.note ?? t.category}</Body>
                  <Body size={12} weight="heavy" color={colors.mute}>{when(t.txnDate)} · {t.category}{t.source === 'sms' ? ' · from SMS' : t.source === 'gmail' ? ' · from Gmail' : ''}</Body>
                </View>
                <Body size={14} weight="heavy" color={t.kind === 'income' ? onPastel.mint : colors.ink}>{t.kind === 'expense' ? '−' : '+'}{formatRupees(t.amount)}</Body>
              </Pressable>,
            ];
          })}
        </View>
        <TabSpacer />
      </ScrollView>

      <TxnSheet open={txnOpen !== null} kind={txnOpen?.kind ?? 'expense'} editing={txnOpen?.editing ?? null} onClose={() => setTxnOpen(null)} />
      <GoalSheet open={goalOpen !== null} goal={goalOpen?.goal ?? null} onClose={() => setGoalOpen(null)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  warn: { backgroundColor: colors.peach, borderRadius: 16, padding: 12, gap: 2 },
  hero: { backgroundColor: colors.mint, borderRadius: 24, paddingVertical: 14, paddingHorizontal: 16, flexDirection: 'row', alignItems: 'center', gap: 14, marginTop: 6 },
  donutHole: { width: 80, height: 80, borderRadius: 40, backgroundColor: colors.mint, alignItems: 'center', justifyContent: 'center' },
  sticker: { position: 'absolute', right: 10, top: -10 },
  half: { flex: 1, minHeight: 48, height: 48, borderRadius: 16 },
  card: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, gap: 6 },
  catRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { flex: 1, height: 12, borderRadius: 6, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 12, borderRadius: 6 },
  coach: { backgroundColor: colors.peach, borderRadius: 12, paddingVertical: 8, paddingHorizontal: 10, marginTop: 4 },
  goal: { backgroundColor: colors.butter, borderRadius: 20, paddingVertical: 12, paddingHorizontal: 14 },
  goalTrack: { height: 10, borderRadius: 5, backgroundColor: colors.bg, marginTop: 8, overflow: 'hidden' },
  goalFill: { height: 10, borderRadius: 5, backgroundColor: colors.ink },
  txn: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
});
