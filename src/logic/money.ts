// Money rules, as pure functions (no React, no Supabase, no clock: "today" is passed in).
// Tested in scripts/test-logic.ts.
import { addDays, parseDay } from '../lib/time';
import type { Budget, Subscription, Transaction } from '../lib/types';

/** "2026-12-16" → "2026-12" */
export const monthKey = (day: string) => day.slice(0, 7);

export interface CategoryTotal { category: string; amount: number }
export interface MonthTotals { month: string; spent: number; income: number; byCategory: CategoryTotal[] }

const round2 = (n: number) => Math.round(n * 100) / 100;

/** Expenses and income for one month; categories sorted biggest first. */
export function monthTotals(txns: Transaction[], month: string): MonthTotals {
  const by = new Map<string, number>();
  let spent = 0;
  let income = 0;
  for (const t of txns) {
    if (monthKey(t.txnDate) !== month) continue;
    if (t.kind === 'income') { income += t.amount; continue; }
    spent += t.amount;
    by.set(t.category, (by.get(t.category) ?? 0) + t.amount);
  }
  const byCategory = [...by].map(([category, amount]) => ({ category, amount: round2(amount) })).sort((a, b) => b.amount - a.amount);
  return { month, spent: round2(spent), income: round2(income), byCategory };
}

export const leftToSpend = (spent: number, budget: number) => Math.max(0, round2(budget - spent));

export function daysInMonth(day: string): number {
  const d = parseDay(day);
  return new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
}

export interface Pace {
  status: 'on pace' | 'ahead' | 'over' | 'no budget';
  percent: number;      // share of the budget spent, 0–100+ (rounded)
  day: number;          // day of the month
  daysInMonth: number;
}

/**
 * Are you spending faster than the month is passing?
 * "ahead" = spent share is more than 10 points ahead of the share of the month gone.
 */
export function paceCheck(spent: number, budget: number, today: string): Pace {
  const day = parseDay(today).getDate();
  const total = daysInMonth(today);
  if (budget <= 0) return { status: 'no budget', percent: 0, day, daysInMonth: total };
  const share = spent / budget;
  const percent = Math.round(share * 100);
  const status = share > 1 ? 'over' : share - day / total > 0.1 ? 'ahead' : 'on pace';
  return { status, percent, day, daysInMonth: total };
}

export interface BudgetRow { category: string; spent: number; limit: number | null; fraction: number; over: boolean; overBy: number }

/** One row per category that has a budget or any spending this month. */
export function budgetRows(totals: MonthTotals, allBudgets: Budget[]): BudgetRow[] {
  const budgets = allBudgets.filter((b) => b.amount > 0); // a 0 budget means "cleared"
  const spentBy = new Map(totals.byCategory.map((c) => [c.category, c.amount]));
  const names = [...new Set([...budgets.map((b) => b.category), ...totals.byCategory.map((c) => c.category)])];
  return names.map((category) => {
    const spent = spentBy.get(category) ?? 0;
    const limit = budgets.find((b) => b.category === category)?.amount ?? null;
    const over = limit !== null && spent > limit;
    return {
      category, spent, limit, over,
      overBy: over ? round2(spent - (limit ?? 0)) : 0,
      fraction: limit ? Math.min(1, spent / limit) : 0,
    };
  }).sort((a, b) => (b.limit ?? 0) - (a.limit ?? 0) || b.spent - a.spent);
}

/** Every ₹500 saved earns 10 cups. */
export const savingsCups = (saved: number) => Math.floor(Math.max(0, saved) / 500) * 10;

/** Same day of month, `n` months later; clamps to the month's last day (31 Jan + 1 → 28 Feb). */
function addMonths(day: string, n: number, dayOfMonth: number): string {
  const d = parseDay(day);
  const target = new Date(d.getFullYear(), d.getMonth() + n, 1);
  const last = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
  target.setDate(Math.min(dayOfMonth, last));
  const pad = (x: number) => String(x).padStart(2, '0');
  return `${target.getFullYear()}-${pad(target.getMonth() + 1)}-${pad(target.getDate())}`;
}

/** The next renewal on or after today; null for a one-time payment already past. */
export function nextRenewal(sub: Subscription, today: string): string | null {
  if (sub.nextDate >= today) return sub.nextDate;
  if (sub.cycle === 'once') return null;
  const step = sub.cycle === 'monthly' ? 1 : 12;
  const dom = parseDay(sub.nextDate).getDate();
  let n = step;
  let next = addMonths(sub.nextDate, n, dom);
  while (next < today) { n += step; next = addMonths(sub.nextDate, n, dom); }
  return next;
}

/** Renewals coming up within `withinDays` days (for the "2 days before" reminder). */
export function renewalsDue(subs: Subscription[], today: string, withinDays: number) {
  const until = addDays(today, withinDays);
  return subs
    .map((s) => ({ sub: s, date: nextRenewal(s, today) }))
    .filter((r): r is { sub: Subscription; date: string } => r.date !== null && r.date <= until);
}

/** What subscriptions cost per month: yearly ones count as a twelfth; one-time ones don't count. */
export const monthlyCost = (subs: Subscription[]) =>
  Math.round(subs.reduce((sum, s) => sum + (s.cycle === 'monthly' ? s.amount : s.cycle === 'yearly' ? s.amount / 12 : 0), 0));

/** ₹ with Indian digit grouping: 1234567 → "₹12,34,567". Negative gets a real minus sign. */
export function formatRupees(n: number): string {
  const sign = n < 0 ? '−' : '';
  const abs = Math.abs(n);
  const whole = Math.floor(abs);
  const paise = Math.round((abs - whole) * 100);
  const s = String(whole);
  const last3 = s.slice(-3);
  const rest = s.slice(0, -3).replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}₹${rest ? `${rest},${last3}` : last3}${paise ? `.${String(paise).padStart(2, '0')}` : ''}`;
}

/** Two-letter tile label: "Food" → "Fd", "Transport" → "Tr". */
export function shortLabel(category: string): string {
  const c = category.trim();
  const known: Record<string, string> = { food: 'Fd' };
  if (known[c.toLowerCase()]) return known[c.toLowerCase()];
  return (c.slice(0, 1).toUpperCase() + c.slice(1, 2).toLowerCase()) || '?';
}

/** Rachel's one-line money comment: the biggest issue first. Lines are our own. */
export function rachelMoneyLine(totals: MonthTotals, rows: BudgetRow[]): string {
  const over = rows.filter((r) => r.over).sort((a, b) => b.overBy - a.overBy)[0];
  if (over) return `${over.category} is over budget by ${formatRupees(over.overBy)}. Skip one ${over.category.toLowerCase()} spend this week and you’re back on track.`;
  if (totals.spent === 0) return 'Nothing spent yet this month. Honestly? Iconic.';
  const top = totals.byCategory[0];
  const share = top.amount / totals.spent;
  if (share >= 0.3) return `${top.category} is ${share >= 0.5 ? 'half' : share >= 0.33 ? 'a third' : 'a big chunk'} of everything. Worth a look this week?`;
  return 'Spending is nicely spread out. Very put-together of you.';
}
