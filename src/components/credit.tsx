// One pay later app's status row (LazyPay, Snapmint, Slice), used on the Money tab's
// "Pay later" card and on the Pay later page (app/credit.tsx).
//   LP  LazyPay                       [Due]
//       ₹1,240 due 5 Jan · 3 days left
import { StyleSheet, View } from 'react-native';
import type { CreditState, CreditStatus } from '../logic/credit';
import { creditLine } from '../logic/credit';
import { colors, onPastel } from '../theme';
import { Body } from './ui';

// Chip colour per state: a pastel with its own dark text, so it stays readable.
export const CREDIT_CHIP: Record<CreditState, { bg: string; fg: string; label: string }> = {
  overdue: { bg: colors.blush, fg: onPastel.blush, label: 'Overdue' },
  due: { bg: colors.peach, fg: onPastel.peach, label: 'Due' },
  open: { bg: colors.lilac, fg: onPastel.lilac, label: 'Using' },
  paid: { bg: colors.mint, fg: onPastel.mint, label: 'Paid' },
};

const INITIALS: Record<CreditStatus['provider'], string> = { lazypay: 'LP', snapmint: 'SM', slice: 'SL' };

export function CreditRow({ status, today }: { status: CreditStatus; today: string }) {
  const chip = CREDIT_CHIP[status.status];
  return (
    <View style={s.row} accessible accessibilityLabel={`${status.name}: ${chip.label}. ${creditLine(status, today)}`}>
      <View style={[s.tile, { backgroundColor: chip.bg }]}><Body size={12} weight="heavy" color={chip.fg}>{INITIALS[status.provider]}</Body></View>
      <View style={{ flex: 1 }}>
        <Body size={14} weight="heavy" numberOfLines={1}>{status.name}</Body>
        <Body size={12} weight="heavy" color={colors.mute}>{creditLine(status, today)}</Body>
      </View>
      <View style={[s.chip, { backgroundColor: chip.bg }]}><Body size={12} weight="heavy" color={chip.fg}>{chip.label}</Body></View>
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  tile: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  chip: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 3 },
});
