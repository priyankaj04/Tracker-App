// Budgets + subscriptions (mockup 19). Opened from "Where it went" on the Money tab.
// Tap a budget row to set its monthly limit; tap a subscription to edit it.
import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import Svg, { Path } from 'react-native-svg';
import { useFeedback } from '../src/components/feedback';
import { AmountSheet, CATEGORIES, OVER_RED, OVER_TEXT, SubSheet, categoryStyle } from '../src/components/money';
import { Body, Display } from '../src/components/ui';
import { MONTH_SHORT, dayKey, parseDay } from '../src/lib/time';
import type { Subscription } from '../src/lib/types';
import { budgetRows, formatRupees, monthKey, monthTotals, monthlyCost, nextRenewal, rachelMoneyLine } from '../src/logic/money';
import { useMoney } from '../src/state/Money';
import { colors } from '../src/theme';

const MONTH_NAME = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const short = (d: string) => `${parseDay(d).getDate()} ${MONTH_SHORT[parseDay(d).getMonth()]}`;

export default function Budgets() {
  const { txns, budgets, subs, setBudget } = useMoney();
  const { toast } = useFeedback();
  const today = dayKey();
  const totals = useMemo(() => monthTotals(txns, monthKey(today)), [txns, today]);
  const rows = useMemo(() => budgetRows(totals, budgets), [totals, budgets]);
  const total = budgets.reduce((sum, b) => sum + b.amount, 0);
  const [editCat, setEditCat] = useState<string | null>(null);
  const [subOpen, setSubOpen] = useState<{ sub: Subscription | null } | null>(null);

  // Categories with no budget and no spending yet can still be given a budget.
  const unused = CATEGORIES.map((c) => c.name).filter((n) => !rows.some((r) => r.category === n));

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <ScrollView contentContainerStyle={s.pad}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="Back" style={s.back}>
            <Svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke={colors.ink} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round"><Path d="M15 5l-7 7 7 7" /></Svg>
          </Pressable>
          <View style={{ flex: 1 }}>
            <Body size={12} weight="heavy" color={colors.primary}>MONEY · BUDGETS</Body>
            <Display size={28} style={{ lineHeight: 30 }}>Budgets + subscriptions</Display>
          </View>
        </View>

        <View style={s.card}>
          <View style={s.head}>
            <Display size={18}>{MONTH_NAME[parseDay(today).getMonth()]} budgets</Display>
            <Body size={12} weight="heavy" color={colors.mute}>{formatRupees(total)} total</Body>
          </View>
          {rows.map((r) => (
            <Pressable key={r.category} onPress={() => setEditCat(r.category)} accessibilityRole="button"
              accessibilityLabel={`${r.category}: ${formatRupees(r.spent)} of ${r.limit === null ? 'no budget' : formatRupees(r.limit)}. Tap to set the budget.`} style={{ gap: 4 }}>
              <View style={s.line}>
                <Body size={13} weight="heavy">{r.category}</Body>
                <Body size={13} weight="heavy" color={r.over ? OVER_TEXT : colors.ink}>
                  {formatRupees(Math.round(r.spent))} / {r.limit === null ? 'set budget' : formatRupees(r.limit)}{r.over ? ' · over' : ''}
                </Body>
              </View>
              <View style={s.track}>
                <View style={[s.fill, { width: `${(r.over ? 1 : r.fraction) * 100}%`, backgroundColor: r.over ? OVER_RED : categoryStyle(r.category).budgetBar }]} />
              </View>
            </Pressable>
          ))}
          {unused.length ? (
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 2 }}>
              {unused.map((n) => (
                <Pressable key={n} onPress={() => setEditCat(n)} style={s.chip} accessibilityRole="button" accessibilityLabel={`Set a budget for ${n}`}>
                  <Body size={12} weight="heavy">+ {n}</Body>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        <View style={s.coach}>
          <Body size={13} style={{ lineHeight: 18 }}><Body size={13} weight="heavy">Rachel:</Body> {rachelMoneyLine(totals, rows)}</Body>
        </View>

        <View style={s.card}>
          <View style={s.head}>
            <Display size={18}>Subscriptions</Display>
            <Body size={12} weight="heavy" color={colors.mute}>{formatRupees(monthlyCost(subs))} / month</Body>
          </View>
          {subs.map((sub) => {
            const next = nextRenewal(sub, today);
            return (
              <Pressable key={sub.id} onPress={() => setSubOpen({ sub })} style={s.subRow} accessibilityRole="button" accessibilityLabel={`${sub.name}, ${formatRupees(sub.amount)}. Tap to edit.`}>
                <View style={{ flex: 1 }}>
                  <Body size={13} weight="heavy">{sub.name}</Body>
                  <Body size={11} weight="heavy" color={colors.mute}>
                    {sub.cycle === 'once' ? `one-time · ${short(sub.nextDate)}` : `renews ${next ? short(next) : '—'}${sub.cycle === 'yearly' ? ' · yearly' : ''}`}
                  </Body>
                </View>
                <Body size={13} weight="heavy">{formatRupees(sub.amount)}</Body>
              </Pressable>
            );
          })}
          <Pressable onPress={() => setSubOpen({ sub: null })} style={s.subRow} accessibilityRole="button" accessibilityLabel="Add a subscription">
            <Body size={13} weight="heavy" color={colors.primary}>+ Add a subscription</Body>
          </Pressable>
          <Body size={12} weight="heavy" color={colors.primary}>You get a reminder 2 days before each renewal.</Body>
        </View>
        <View style={{ height: 30 }} />
      </ScrollView>

      <AmountSheet open={editCat !== null} kicker="MONEY · BUDGET" title={`${editCat ?? ''} budget`} label="Monthly limit (0 to clear)"
        initial={budgets.find((b) => b.category === editCat)?.amount ?? null} saveLabel="Save budget"
        onClose={() => setEditCat(null)}
        onSave={async (n) => { if (!editCat) return; await setBudget(editCat, n); toast(n ? `${editCat} budget: ${formatRupees(n)} a month` : `${editCat} budget cleared`); setEditCat(null); }} />
      <SubSheet open={subOpen !== null} sub={subOpen?.sub ?? null} onClose={() => setSubOpen(null)} />
    </SafeAreaView>
  );
}

const s = StyleSheet.create({
  pad: { paddingTop: 22, paddingHorizontal: 20, gap: 12 },
  back: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
  card: { backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.line, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14, gap: 8 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 },
  line: { flexDirection: 'row', justifyContent: 'space-between' },
  track: { height: 10, borderRadius: 5, backgroundColor: colors.soft, overflow: 'hidden' },
  fill: { height: 10, borderRadius: 5 },
  chip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 99, backgroundColor: colors.soft },
  coach: { backgroundColor: colors.peach, borderRadius: 22, paddingVertical: 12, paddingHorizontal: 14 },
  subRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8, minHeight: 44, paddingVertical: 5, borderBottomWidth: 1, borderBottomColor: colors.soft },
});
