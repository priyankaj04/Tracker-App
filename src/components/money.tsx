// Pieces shared by the Money tab and the Budgets screen:
//   CATEGORIES      names and colours (bar colours and tile pastels from mockup 7)
//   Donut           the "54% spent" ring
//   TxnSheet        dialog to add or edit an expense / income
//   AmountSheet     small dialog for one number (a budget, money into savings)
//   GoalSheet, SubSheet   savings goal and subscription dialogs
import { useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { addDays, dayKey, prettyDay } from '../lib/time';
import type { SavingsGoal, SubCycle, Subscription, Transaction, TxnKind } from '../lib/types';
import { formatRupees, savingsCups } from '../logic/money';
import { useMoney } from '../state/Money';
import { colors, fonts, onPastel } from '../theme';
import { Sheet, useFeedback, useEdited } from './feedback';
import { Field, Segmented } from './inputs';
import { Body, Button } from './ui';

export const CATEGORIES: { name: string; bar: string; tile: string; budgetBar: string }[] = [
  { name: 'Food', bar: '#F4A57E', tile: '#FFD9C2', budgetBar: '#E8774A' },
  { name: 'Courses', bar: '#B9A5EC', tile: '#D9CCF5', budgetBar: '#B9A5EC' },
  { name: 'Fun', bar: '#EE9AB4', tile: '#F8D0DC', budgetBar: '#EE9AB4' },
  { name: 'Gym', bar: '#F2CD4A', tile: '#FFEBA8', budgetBar: '#F2CD4A' },
  { name: 'Transport', bar: '#7FAEE6', tile: '#CFE3FA', budgetBar: '#7FAEE6' },
  { name: 'Shopping', bar: '#6CC9A0', tile: '#C8EEDC', budgetBar: '#6CC9A0' },
  { name: 'Bills', bar: '#A99FBF', tile: '#E6DDF8', budgetBar: '#A99FBF' },
  { name: 'Other', bar: '#C9BFB0', tile: '#F3EEE6', budgetBar: '#C9BFB0' },
];
export const INCOME_CATEGORIES = ['Pocket money', 'Salary', 'Stipend', 'Freelance', 'Gift', 'Other'];
export const OVER_RED = '#C44545';
export const OVER_TEXT = '#A33A3A';

export const categoryStyle = (name: string) =>
  CATEGORIES.find((c) => c.name === name) ?? { name, bar: '#C9BFB0', tile: '#F3EEE6', budgetBar: '#C9BFB0' };

/** Ring like the mockup's conic gradient: ink for the spent share, cream for the rest. */
export function Donut({ fraction, size = 108, thickness = 14, track = colors.bg, color = colors.ink, children }: {
  fraction: number; size?: number; thickness?: number; track?: string; color?: string; children?: React.ReactNode;
}) {
  const r = (size - thickness) / 2;
  const c = 2 * Math.PI * r;
  const f = Math.max(0, Math.min(1, fraction));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Svg width={size} height={size} style={StyleSheet.absoluteFill}>
        <Circle cx={size / 2} cy={size / 2} r={r} stroke={track} strokeWidth={thickness} fill="none" />
        {f > 0 ? (
          <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={thickness} fill="none"
            strokeDasharray={`${c * f} ${c}`} transform={`rotate(-90 ${size / 2} ${size / 2})`} />
        ) : null}
      </Svg>
      {children}
    </View>
  );
}

/** Text box for money: digits and one dot only, shown in big Lilita One. */
function MoneyInput({ value, onChange, label }: { value: string; onChange: (v: string) => void; label: string }) {
  return (
    <View style={s.moneyBox}>
      <Body size={28} weight="heavy" color={colors.mute}>₹</Body>
      <TextInput value={value} onChangeText={(v) => onChange(v.replace(/[^0-9.]/g, '').replace(/(\..*)\./g, '$1').slice(0, 10))}
        keyboardType="decimal-pad" placeholder="0" placeholderTextColor="#C9BFB0" style={s.moneyText} accessibilityLabel={label} autoFocus />
    </View>
  );
}

const parseAmount = (v: string) => { const n = Number(v); return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null; };

/** Add or edit an expense / income. Delete asks first. */
function TxnSheetInner({ open, kind, editing, onClose }: { open: boolean; kind: TxnKind; editing: Transaction | null; onClose: () => void }) {
  const { saveTxn, deleteTxn } = useMoney();
  const { toast } = useFeedback();
  const today = dayKey();
  const [k, setK] = useState<TxnKind>(editing?.kind ?? kind);
  const [amount, setAmount] = useState(editing ? String(editing.amount) : '');
  const [category, setCategory] = useState(editing?.category ?? (kind === 'income' ? INCOME_CATEGORIES[0] : 'Food'));
  const [note, setNote] = useState(editing?.note ?? '');
  const [date, setDate] = useState(editing?.txnDate ?? today);

  const names = k === 'expense' ? CATEGORIES.map((c) => c.name) : INCOME_CATEGORIES;

  async function save() {
    const n = parseAmount(amount);
    if (!n) return toast('Type an amount first.');
    await saveTxn({ id: editing?.id, kind: k, amount: n, category, note: note.trim() || null, txnDate: date });
    onClose();
    toast(`${editing ? 'Updated' : 'Added'}: ${k === 'expense' ? '−' : '+'}${formatRupees(n)} · ${category}`);
  }

  // No "are you sure?" here: it deletes straight away and the toast offers Undo instead.
  async function remove() {
    if (!editing) return;
    const gone = editing;
    await deleteTxn(gone.id);
    onClose();
    toast(`Deleted ${gone.note ?? gone.category} · ${formatRupees(gone.amount)}`, {
      undo: () => { void saveTxn({ ...gone }); },
    });
  }

  const dayLabel = date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : prettyDay(date);
  const dirty = useEdited([k, amount, category, note, date], open);

  return (
    <Sheet visible={open} dirty={dirty} onClose={onClose} kicker={k === 'expense' ? 'MONEY · EXPENSE' : 'MONEY · INCOME'}
      title={editing ? 'Edit entry' : k === 'expense' ? 'Add an expense' : 'Add income'}
      footer={(
        <View style={{ gap: 8 }}>
          <Button title={editing ? 'Save changes' : k === 'expense' ? 'Add expense' : 'Add income'} kind="accent" onPress={save} />
          {editing ? <Button title="Delete" kind="soft" onPress={remove} /> : null}
        </View>
      )}>
      {editing ? (
        <Segmented<TxnKind> label="Type" value={k} onPick={(v) => { setK(v); setCategory(v === 'income' ? INCOME_CATEGORIES[0] : 'Food'); }}
          options={[{ id: 'expense', label: 'Expense' }, { id: 'income', label: 'Income' }]} />
      ) : null}
      <MoneyInput value={amount} onChange={setAmount} label="Amount in rupees" />
      <Body size={13} weight="heavy">Category</Body>
      <View style={s.grid}>
        {names.map((n) => {
          const on = n === category;
          const st = categoryStyle(n);
          return (
            <Pressable key={n} onPress={() => setCategory(n)} accessibilityRole="radio" accessibilityState={{ checked: on }}
              style={[s.cat, { backgroundColor: on ? st.tile : colors.soft, borderColor: on ? colors.ink : 'transparent' }]}>
              <Body size={12} weight="heavy" style={{ textAlign: 'center' }}>{n}</Body>
            </Pressable>
          );
        })}
      </View>
      <Field label="Note" value={note} onChange={setNote} placeholder={k === 'expense' ? 'Zomato dinner' : 'December stipend'} maxLength={80} />
      <Body size={13} weight="heavy">When</Body>
      <View style={s.dateRow}>
        <Pressable onPress={() => setDate(addDays(date, -1))} style={s.step} accessibilityRole="button" accessibilityLabel="One day earlier"><Body weight="heavy">−1 day</Body></Pressable>
        <Body size={16} weight="heavy" style={{ flex: 1, textAlign: 'center' }}>{dayLabel}</Body>
        <Pressable onPress={() => date < today && setDate(addDays(date, 1))} style={[s.step, date >= today && { opacity: 0.4 }]}
          accessibilityRole="button" accessibilityLabel="One day later" disabled={date >= today}><Body weight="heavy">+1 day</Body></Pressable>
      </View>
    </Sheet>
  );
}

/** One number: a category's budget, or money to put into savings. */
function AmountSheetInner({ open, kicker, title, label, initial, saveLabel, onSave, onClose, extra }: {
  open: boolean; kicker: string; title: string; label: string; initial: number | null; saveLabel: string;
  onSave: (n: number) => Promise<void>; onClose: () => void; extra?: React.ReactNode;
}) {
  const { toast } = useFeedback();
  const [v, setV] = useState(initial ? String(initial) : '');
  const dirty = useEdited(v, open);
  return (
    <Sheet visible={open} dirty={dirty} onClose={onClose} kicker={kicker} title={title}
      footer={<Button title={saveLabel} kind="accent" onPress={async () => {
        const n = v.trim() === '' ? 0 : Number(v);
        if (!Number.isFinite(n) || n < 0) return toast('That doesn’t look like an amount.');
        await onSave(Math.round(n * 100) / 100);
      }} />}>
      <Body size={13} weight="heavy">{label}</Body>
      <MoneyInput value={v} onChange={setV} label={label} />
      {extra}
    </Sheet>
  );
}

/** Create or edit the savings goal; quick buttons to add money to it. */
function GoalSheetInner({ open, goal, onClose }: { open: boolean; goal: SavingsGoal | null; onClose: () => void }) {
  const { saveGoal } = useMoney();
  const { toast, celebrate } = useFeedback();
  const [name, setName] = useState(goal?.name ?? '');
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [add, setAdd] = useState(0);
  const dirty = useEdited([name, target, add], open);

  async function save() {
    const t = parseAmount(target);
    if (!name.trim()) return toast('What are you saving for?');
    if (!t) return toast('Set a target amount.');
    const saved = (goal?.saved ?? 0) + add;
    await saveGoal({ id: goal?.id, name: name.trim(), target: t, saved });
    onClose();
    const newCups = savingsCups(saved) - savingsCups(goal?.saved ?? 0);
    if (add > 0) celebrate(newCups > 0 ? 'coin' : 'done');
    toast(add ? `${formatRupees(add)} saved${newCups > 0 ? ` · +${newCups} cups` : ''}` : 'Savings goal saved');
  }

  return (
    <Sheet visible={open} dirty={dirty} onClose={onClose} kicker="MONEY · SAVINGS" title={goal ? goal.name : 'New savings goal'}
      footer={<Button title={add ? `Save + add ${formatRupees(add)}` : 'Save'} kind="accent" onPress={save} />}>
      <Field label="Saving for" value={name} onChange={setName} placeholder="Guitar amp" maxLength={40} />
      <Field label="Target (₹)" value={target} onChange={(v) => setTarget(v.replace(/[^0-9.]/g, ''))} numeric placeholder="12000" />
      {goal ? (
        <>
          <Body size={13} weight="heavy">Put money in · {formatRupees(goal.saved + add)} saved</Body>
          <View style={{ flexDirection: 'row', gap: 6 }}>
            {[100, 500, 1000].map((n) => (
              <Pressable key={n} onPress={() => setAdd(add + n)} style={[s.step, { flex: 1 }]} accessibilityRole="button" accessibilityLabel={`Add ${n} rupees`}>
                <Body weight="heavy">+{formatRupees(n)}</Body>
              </Pressable>
            ))}
            <Pressable onPress={() => setAdd(0)} style={[s.step, { flex: 1 }]} accessibilityRole="button" accessibilityLabel="Reset"><Body weight="heavy">Reset</Body></Pressable>
          </View>
          <Body size={12} weight="heavy" color={onPastel.butter}>Every ₹500 saved also earns 10 cups</Body>
        </>
      ) : null}
    </Sheet>
  );
}

const CYCLES: { id: SubCycle; label: string }[] = [{ id: 'monthly', label: 'Monthly' }, { id: 'yearly', label: 'Yearly' }, { id: 'once', label: 'One-time' }];

function SubSheetInner({ open, sub, onClose }: { open: boolean; sub: Subscription | null; onClose: () => void }) {
  const { saveSub, deleteSub } = useMoney();
  const { toast, confirm } = useFeedback();
  const today = dayKey();
  const [name, setName] = useState(sub?.name ?? '');
  const [amount, setAmount] = useState(sub ? String(sub.amount) : '');
  const [cycle, setCycle] = useState<SubCycle>(sub?.cycle ?? 'monthly');
  const [date, setDate] = useState(sub?.nextDate ?? today);
  const dirty = useEdited([name, amount, cycle, date], open);

  async function save() {
    const n = parseAmount(amount);
    if (!name.trim()) return toast('Give it a name.');
    if (!n) return toast('How much is it?');
    await saveSub({ id: sub?.id, name: name.trim(), amount: n, cycle, nextDate: date });
    onClose();
    toast(cycle === 'once' ? `${name.trim()} saved` : `${name.trim()} saved · reminder 2 days before`);
  }
  async function remove() {
    if (!sub) return;
    const ok = await confirm({ title: `Remove ${sub.name}?`, message: 'Its renewal reminder is cancelled too.', confirmLabel: 'Remove', destructive: true });
    if (!ok) return;
    await deleteSub(sub.id); onClose(); toast(`${sub.name} removed`);
  }

  return (
    <Sheet visible={open} dirty={dirty} onClose={onClose} kicker="MONEY · SUBSCRIPTION" title={sub ? sub.name : 'Add a subscription'}
      footer={(
        <View style={{ gap: 8 }}>
          <Button title="Save" kind="accent" onPress={save} />
          {sub ? <Button title="Remove" kind="soft" onPress={remove} /> : null}
        </View>
      )}>
      <Field label="Name" value={name} onChange={setName} placeholder="Spotify" maxLength={40} />
      <Field label="Amount (₹)" value={amount} onChange={(v) => setAmount(v.replace(/[^0-9.]/g, ''))} numeric placeholder="119" />
      <Segmented<SubCycle> label="How often" options={CYCLES} value={cycle} onPick={setCycle} />
      <Body size={13} weight="heavy">{cycle === 'once' ? 'Paid on' : 'Next renewal'}</Body>
      <View style={s.dateRow}>
        <Pressable onPress={() => setDate(addDays(date, -1))} style={s.step} accessibilityRole="button" accessibilityLabel="One day earlier"><Body weight="heavy">−1</Body></Pressable>
        <Pressable onPress={() => setDate(addDays(date, -7))} style={s.step} accessibilityRole="button" accessibilityLabel="One week earlier"><Body weight="heavy">−7</Body></Pressable>
        <Body size={15} weight="heavy" style={{ flex: 1, textAlign: 'center' }}>{prettyDay(date)}</Body>
        <Pressable onPress={() => setDate(addDays(date, 7))} style={s.step} accessibilityRole="button" accessibilityLabel="One week later"><Body weight="heavy">+7</Body></Pressable>
        <Pressable onPress={() => setDate(addDays(date, 1))} style={s.step} accessibilityRole="button" accessibilityLabel="One day later"><Body weight="heavy">+1</Body></Pressable>
      </View>
    </Sheet>
  );
}

const s = StyleSheet.create({
  moneyBox: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 16, minHeight: 72 },
  moneyText: { flex: 1, fontFamily: fonts.display, fontSize: 40, color: colors.ink, paddingVertical: 6 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cat: { width: '22.8%', height: 58, borderRadius: 16, borderWidth: 2, alignItems: 'center', justifyContent: 'center', padding: 4 },
  dateRow: { flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: '#fff', borderWidth: 1.5, borderColor: colors.border, borderRadius: 14, padding: 4 },
  step: { minWidth: 44, height: 44, paddingHorizontal: 10, borderRadius: 11, backgroundColor: colors.soft, alignItems: 'center', justifyContent: 'center' },
});

/** Mounted only while open, so the form starts fresh from its props each time. */
export function TxnSheet(props: Parameters<typeof TxnSheetInner>[0]) {
  return props.open ? <TxnSheetInner {...props} /> : null;
}

/** Mounted only while open, so the form starts fresh from its props each time. */
export function AmountSheet(props: Parameters<typeof AmountSheetInner>[0]) {
  return props.open ? <AmountSheetInner {...props} /> : null;
}

/** Mounted only while open, so the form starts fresh from its props each time. */
export function GoalSheet(props: Parameters<typeof GoalSheetInner>[0]) {
  return props.open ? <GoalSheetInner {...props} /> : null;
}

/** Mounted only while open, so the form starts fresh from its props each time. */
export function SubSheet(props: Parameters<typeof SubSheetInner>[0]) {
  return props.open ? <SubSheetInner {...props} /> : null;
}
