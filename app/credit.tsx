// Pay later page: LazyPay, Snapmint and Slice, read from SMS. Opened from the
// "Pay later" card on the Money tab.
//   1. what's due on each app and whether you've paid it ("I paid it" if the SMS never came)
//   2. analysis: spent on credit each month, average a month, purchases, by app, top shops
// All the sums are pure functions in src/logic/credit.ts.
import { router } from 'expo-router';
import { useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { CreditRow } from '../src/components/credit';
import { useFeedback } from '../src/components/feedback';
import { GrowBar } from '../src/components/motion';
import { Body, Button, Display, StatTile } from '../src/components/ui';
import { MONTH_SHORT, dayKey, parseDay } from '../src/lib/time';
import { CREDIT_START_DAY, creditInsights, creditSummary, type CreditStatus } from '../src/logic/credit';
import { formatRupees } from '../src/logic/money';
import { friendlyError } from '../src/lib/net';
import { useMoney } from '../src/state/Money';
import { colors, strong } from '../src/theme';

const monthLabel = (m: string) => `${MONTH_SHORT[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const short = (d: string) => `${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]} ${parseDay(d).getFullYear()}`;

export default function Credit() {
  const { credits, markCreditPaid } = useMoney();
  const { confirm, toast } = useFeedback();
  const today = dayKey();
  const rows = useMemo(() => creditSummary(credits, today), [credits, today]);
  const a = useMemo(() => creditInsights(credits, today), [credits, today]);
  const maxMonth = Math.max(1, ...a.months.map((m) => m.spent));
  const maxApp = Math.max(1, ...a.byProvider.map((p) => p.spent));

  const paidIt = async (r: CreditStatus) => {
    const left = Math.round((r.due - r.paid) * 100) / 100;
    const ok = await confirm({ title: `Mark ${r.name} as paid?`, message: `Adds a ${formatRupees(left)} repayment for today. Use this when no SMS came for it.`, confirmLabel: 'I paid it' });
    if (!ok) return;
    try { await markCreditPaid(r.provider, left); toast(`${r.name} marked paid`); } catch (e) { toast(friendlyError(e, 'Could not save')); }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5l-7 7 7 7" /></Svg>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Body size={12} weight="heavy" color={colors.primary}>MONEY · PAY LATER</Body>
            <Display size={28} style={{ lineHeight: 30 }}>Pay later</Display>
          </View>
        </View>

        <View style={s.card}>
          <Display size={18}>Did I pay?</Display>
          {rows.length === 0 ? (
            <Body size={13} weight="heavy" color={colors.mute}>Nothing yet. Purchases, bills and repayments on LazyPay, Snapmint and Slice show up here from their SMS (turn on Bank SMS in Automatic logging).</Body>
          ) : rows.map((r) => (
            <View key={r.provider} style={{ gap: 6 }}>
              <CreditRow status={r} today={today} />
              {r.status === 'due' || r.status === 'overdue' ? (
                <Button title="I paid it" kind="soft" style={s.small} onPress={() => paidIt(r)} accessibilityLabel={`I paid ${r.name}`} />
              ) : null}
            </View>
          ))}
        </View>

        <View style={s.tiles}>
          <StatTile label="Average a month" value={formatRupees(Math.round(a.averagePerMonth))} sub={`over ${a.months.length} ${a.months.length === 1 ? 'month' : 'months'}`} bg={colors.lilac} />
          <StatTile label="Purchases" value={String(a.purchases)} sub={`${formatRupees(Math.round(a.totalSpent))} in all`} bg={colors.peach} />
        </View>
        <View style={s.tiles}>
          <StatTile label="Average purchase" value={formatRupees(Math.round(a.averagePurchase))} bg={colors.butter} />
          <StatTile label="Paid back" value={formatRupees(Math.round(a.repaid))} bg={colors.mint} />
        </View>

        <View style={s.card}>
          <Display size={18}>Each month</Display>
          {a.months.map((m) => (
            <View key={m.month} style={s.barRow}>
              <Body size={13} weight="heavy" style={{ width: 58 }}>{monthLabel(m.month)}</Body>
              <GrowBar value={m.spent / maxMonth} color={strong.lilac} track={colors.soft} height={12} style={{ flex: 1 }} />
              <Body size={13} weight="heavy" style={{ width: 92, textAlign: 'right' }}>{formatRupees(Math.round(m.spent))} · {m.purchases}</Body>
            </View>
          ))}
          <Body size={12} weight="heavy" color={colors.mute}>Amount and number of purchases. Months you didn’t use credit count as ₹0 in the average.</Body>
        </View>

        {a.byProvider.length ? (
          <View style={s.card}>
            <Display size={18}>By app</Display>
            {a.byProvider.map((p) => (
              <View key={p.provider} style={s.barRow}>
                <Body size={13} weight="heavy" style={{ width: 72 }}>{p.name}</Body>
                <GrowBar value={p.spent / maxApp} color={strong.peach} track={colors.soft} height={12} style={{ flex: 1 }} />
                <Body size={13} weight="heavy" style={{ width: 92, textAlign: 'right' }}>{formatRupees(Math.round(p.spent))} · {p.purchases}</Body>
              </View>
            ))}
          </View>
        ) : null}

        {a.topMerchants.length ? (
          <View style={s.card}>
            <Display size={18}>Where you use it</Display>
            {a.topMerchants.map((m) => (
              <View key={m.merchant} style={s.line}>
                <Body size={14} weight="heavy" numberOfLines={1} style={{ flex: 1 }}>{m.merchant}</Body>
                <Body size={13} weight="heavy" color={colors.mute}>{m.purchases} {m.purchases === 1 ? 'time' : 'times'} · {formatRupees(Math.round(m.spent))}</Body>
              </View>
            ))}
          </View>
        ) : null}

        <Body size={12} weight="heavy" color={colors.mute} style={{ textAlign: 'center' }}>
          Read from SMS since {short(CREDIT_START_DAY)}. A purchase counts as spent the day you buy; paying it back only marks it paid.
        </Body>
        <View style={{ height: 32 }} />
      </ScrollView>
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  tiles: { flexDirection: 'row', gap: 10 },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  small: { minHeight: 44, height: 44, borderRadius: 14, alignSelf: 'flex-start', paddingHorizontal: 16, marginLeft: 46 },
});
