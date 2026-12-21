// Pay later / credit apps (LazyPay, Snapmint, Slice), as pure functions.
// Tested in scripts/test-logic.ts.
//
//   classifySms     one SMS → credit used / a bill / a repayment, and/or an expense
//   parseDueDate    "due on 05-Jan-2027", "due by 5th Jan", "05/01/27" → "2027-01-05"
//   creditSummary   per app: how much is due, by when, and whether you've paid it
//   creditLine      that status as one short line for the Money tab
//   creditInsights  analysis: spent on credit per month, average a month, purchases, top shops
//
// The rule for counting: a purchase on credit counts as spent on the day you buy
// (it becomes an expense then). The repayment next month only marks the bill as paid,
// so the same money is never counted twice.
//
// These patterns are written from the usual shapes of these messages. If a real message
// is missed or read wrongly, add it as a test and widen the pattern.
import { MONTH_SHORT, daysBetween, parseDay } from '../lib/time';
import type { CreditEvent, CreditKind, CreditProvider } from '../lib/types';
import { type FoundMoney, cleanMerchant, guessCategory, looksLikeBankSender, parseBankSms } from './auto';
import { formatRupees, monthKey } from './money';

/** Credit is read from SMS that arrive on or after this day (the owner asked to start from 20 Dec 2026). */
export const CREDIT_START_DAY = '2026-12-20';

export const PROVIDER_NAMES: Record<CreditProvider, string> = { lazypay: 'LazyPay', snapmint: 'Snapmint', slice: 'Slice' };

// Sender ids look like "JM-LZYPAY"; the part after the dash names the app.
const IN_SENDER: [CreditProvider, RegExp][] = [
  ['lazypay', /LZYPAY|LAZYPY|LAZYPA|LZPAY|lazy ?pay/i],
  ['snapmint', /SNPMNT|SNAPMT|SNPMIN|SNAPMN|snap ?mint/i],
  ['slice', /SLICE|SLCEIT|SLCPAY/i],
];
// A bank message that names the app ("debited ... to LAZYPAY") is a repayment.
const IN_TEXT: [CreditProvider, RegExp][] = [
  ['lazypay', /lazy ?pay/i],
  ['snapmint', /snap ?mint/i],
  ['slice', /\bslice\b/i],
];

/** Which credit app a message is about, and whether the app itself sent it. null = none of them. */
export function creditProviderOf(address: string, body: string): { provider: CreditProvider; fromProvider: boolean } | null {
  for (const [provider, re] of IN_SENDER) if (re.test(address)) return { provider, fromProvider: true };
  for (const [provider, re] of IN_TEXT) if (re.test(body)) return { provider, fromProvider: false };
  return null;
}

// ---------------------------------------------------------------- due dates

const MONTH_RE = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';
const DAY_MONTH = new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?[\\s\\-/.]*${MONTH_RE}(?:[\\s\\-/.,']*(\\d{4}|\\d{2})(?!\\d))?`, 'i');
const MONTH_DAY = new RegExp(`${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?`, 'i');
const NUMERIC = /(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})(?!\d)/;
const monthIndex = (name: string) => MONTH_SHORT.findIndex((m) => m.toLowerCase() === name.slice(0, 3).toLowerCase());
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The due date in a bill message, as a day key, or null. Dates are read day-first
 * (Indian style: 05/01/27 is 5 January). With no year, the year that puts the date
 * nearest the message is used (a December SMS saying "due 5th Jan" means next January).
 */
export function parseDueDate(text: string, smsDay: string): string | null {
  const at = text.search(/\bdue\b|\bpay by\b|\bby\b/i);
  const t = at >= 0 ? text.slice(at) : text;
  const found: { index: number; d: number; m: number; y: number | null }[] = [];
  const dm = DAY_MONTH.exec(t);
  if (dm) found.push({ index: dm.index, d: Number(dm[1]), m: monthIndex(dm[2]), y: dm[3] ? Number(dm[3]) : null });
  const md = MONTH_DAY.exec(t);
  if (md) found.push({ index: md.index, d: Number(md[2]), m: monthIndex(md[1]), y: md[3] ? Number(md[3]) : null });
  const nu = NUMERIC.exec(t);
  if (nu) found.push({ index: nu.index, d: Number(nu[1]), m: Number(nu[2]) - 1, y: Number(nu[3]) });
  found.sort((a, b) => a.index - b.index);
  const smsYear = Number(smsDay.slice(0, 4));
  for (const f of found) {
    if (f.m < 0 || f.m > 11 || f.d < 1 || f.d > 31) continue;
    let y = f.y === null ? null : f.y < 100 ? 2000 + f.y : f.y;
    if (y !== null && Math.abs(y - smsYear) > 1) y = null; // "Jan, 10 days left" is not the year 2010
    let key = `${y ?? smsYear}-${pad(f.m + 1)}-${pad(f.d)}`;
    if (parseDay(key).getDate() !== f.d) continue; // 31 Feb and friends
    if (y === null && daysBetween(smsDay, key) < -60) key = `${smsYear + 1}-${pad(f.m + 1)}-${pad(f.d)}`;
    return key;
  }
  return null;
}

// ---------------------------------------------------------------- one SMS

export interface FoundCredit { provider: CreditProvider; kind: CreditKind; amount: number; dueDay: string | null; merchant: string | null }

const AMOUNT = /(?:rs\.?|inr|₹)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const SKIP = /\b(otp|one time password|verification code|congratulations|pre-?approved|limit (is |has been )?(increased|upgraded|enhanced|available|activated)|credit limit of|declined|failed|unsuccessful|reversed|refund)\b/i;
// Ad words. A bill or purchase SMS often has a cashback line too, so these only skip a
// message that isn't clearly a bill, a repayment or a purchase ("spent" / "debited").
const PROMO = /\b(offer|cashback|reward|apply now|get up to|shop now)\b/i;
const CLEAR_SPEND = /\b(spent|debited)\b/i;
// Not a bare "repay": bill reminders say "repay now" / "repay early".
const REPAID = /\b(repayment (of .{0,24})?(has been |is |was )?(received|successful|done)|repaid|received your payment|payment (of .{0,24})?(has been |is |was )?(received|successful|done)|thank(s| you) for (your |the )?(re)?payment|bill (payment|paid)|emi (paid|payment received)|dues? (cleared|paid)|paid (off|successfully))\b/i;
const BILL = /\b(is due|due (on|by|date)|bill (of|is|has been|generated|amount)|statement|total (amount )?due|minimum due|emi of|pay by)\b/i;
const SPEND = /\b(spent|paid|payment of|purchase|transaction of|txn of|used|order|debited|sent)\b/i;
const DEBIT = /\b(debited|paid|sent|withdrawn|dr\.?|debit)\b/i;
// Slice is also a bank: only its card / pay later messages are credit.
const SLICE_CREDIT = /\b(card|credit|pay ?later|borrow|emi|bill)\b/i;

const amountOf = (body: string) => {
  const a = AMOUNT.exec(body);
  const n = a ? Number(a[1].replace(/,/g, '')) : 0;
  return n > 0 && n < 10_00_000 ? n : null;
};
const merchantOf = (body: string) => {
  const m = /(?:\bat|\bto|\btowards)\s+([A-Za-z0-9@._&' -]{2,40}?)(?=\s+(?:on|via|ref|upi|using|from|for|by|dated|with|is|has|was|through)\b|[.,;(]|$)/i.exec(body);
  const name = m ? cleanMerchant(m[1]) : null;
  return name && !/^(your|you|the|a)\b/i.test(name) ? name : null;
};

/**
 * Reads one SMS. Returns what it means for credit (or null), and the expense or income
 * it is (or null). A purchase on credit is both: credit used AND an expense today.
 * A repayment or bill is credit only. A message about none of the apps goes through the
 * normal bank rules.
 */
export function classifySms(address: string, body: string, smsDay: string): { credit: FoundCredit | null; money: FoundMoney | null } {
  const bank = () => ({ credit: null, money: looksLikeBankSender(address) ? parseBankSms(body) : null });
  const none = { credit: null, money: null };
  const c = creditProviderOf(address, body);
  if (!c) return bank();
  const amount = amountOf(body);

  // A bank (or UPI app) saying money went to the app: that's paying it back.
  if (!c.fromProvider) {
    if (amount && DEBIT.test(body) && !SKIP.test(body)) {
      return { credit: { provider: c.provider, kind: 'repaid', amount, dueDay: null, merchant: null }, money: null };
    }
    return bank();
  }

  if (SKIP.test(body) || !amount) return none;
  if (PROMO.test(body) && !REPAID.test(body) && !BILL.test(body) && !CLEAR_SPEND.test(body)) return none;
  const { provider } = c;
  if (REPAID.test(body)) return { credit: { provider, kind: 'repaid', amount, dueDay: null, merchant: null }, money: null };
  if (BILL.test(body)) return { credit: { provider, kind: 'bill', amount, dueDay: parseDueDate(body, smsDay), merchant: null }, money: null };
  if (SPEND.test(body)) {
    if (provider === 'slice' && !SLICE_CREDIT.test(body)) return bank(); // a Slice savings account payment
    const merchant = merchantOf(body);
    const label = `${merchant ?? 'Purchase'} · ${PROVIDER_NAMES[provider]}`;
    return {
      credit: { provider, kind: 'spend', amount, dueDay: null, merchant },
      money: { amount, merchant: label, kind: 'expense', category: guessCategory(`${merchant ?? ''} ${body}`), subscription: false },
    };
  }
  return provider === 'slice' ? bank() : none;
}

// ---------------------------------------------------------------- status per app

export type CreditState = 'overdue' | 'due' | 'open' | 'paid';
export interface CreditStatus {
  provider: CreditProvider;
  name: string;
  status: CreditState;      // open = used, but no bill yet
  due: number;              // the latest bill (0 if none)
  dueDay: string | null;
  daysLeft: number | null;  // until the due day (negative = late)
  paid: number;             // paid towards the latest bill (or the last repayment, with no bill)
  paidDay: string | null;
  unbilled: number;         // used since the latest bill (or since the last repayment)
  usedThisMonth: number;
}

const round2 = (n: number) => Math.round(n * 100) / 100;
const byDay = (a: CreditEvent, b: CreditEvent) => a.day.localeCompare(b.day);
const sum = (list: CreditEvent[]) => round2(list.reduce((s, e) => s + e.amount, 0));

/**
 * The same bill reminder arrives several times, and one repayment can come as both a bank
 * SMS and the app's SMS: same app, kind and amount within 2 days counts once.
 * (Purchases are never merged: two ₹100 coffees on one day are two purchases.)
 */
function dedupe(events: CreditEvent[]): CreditEvent[] {
  const out: CreditEvent[] = [];
  for (const e of [...events].sort(byDay)) {
    if (e.kind !== 'spend' && out.some((o) => o.provider === e.provider && o.kind === e.kind
      && Math.abs(o.amount - e.amount) < 0.01 && Math.abs(daysBetween(o.day, e.day)) <= 2)) continue;
    out.push(e);
  }
  return out;
}

const ORDER: Record<CreditState, number> = { overdue: 0, due: 1, open: 2, paid: 3 };

/** One row per app you've used: what's due, by when, and whether it's paid. Most urgent first. */
export function creditSummary(events: CreditEvent[], today: string): CreditStatus[] {
  const all = dedupe(events);
  const rows: CreditStatus[] = [];
  for (const provider of Object.keys(PROVIDER_NAMES) as CreditProvider[]) {
    const mine = all.filter((e) => e.provider === provider);
    if (!mine.length) continue;
    const spends = mine.filter((e) => e.kind === 'spend');
    const repaid = mine.filter((e) => e.kind === 'repaid');
    const bills = mine.filter((e) => e.kind === 'bill');
    const usedThisMonth = sum(spends.filter((e) => monthKey(e.day) === monthKey(today)));
    const base = { provider, name: PROVIDER_NAMES[provider], usedThisMonth };
    const latest = bills[bills.length - 1];
    if (latest) {
      // The bill's cycle starts at the first reminder for it (same due day), so a payment
      // made between two reminders still counts.
      const start = bills.filter((b) => b.dueDay === latest.dueDay && b.amount === latest.amount)[0].day;
      const towards = repaid.filter((r) => daysBetween(start, r.day) >= -2);
      const paid = sum(towards);
      const status: CreditState = paid >= latest.amount - 0.5 ? 'paid' : latest.dueDay && latest.dueDay < today ? 'overdue' : 'due';
      rows.push({
        ...base, status, due: latest.amount, dueDay: latest.dueDay,
        daysLeft: latest.dueDay ? daysBetween(today, latest.dueDay) : null,
        paid, paidDay: towards.length ? towards[towards.length - 1].day : null,
        unbilled: sum(spends.filter((s) => s.day > start)),
      });
      continue;
    }
    const last = repaid[repaid.length - 1];
    const unbilled = sum(spends.filter((s) => !last || s.day > last.day));
    rows.push({
      ...base, status: unbilled > 0 ? 'open' : 'paid', due: 0, dueDay: null, daysLeft: null,
      paid: last?.amount ?? 0, paidDay: last?.day ?? null, unbilled,
    });
  }
  return rows.sort((a, b) => ORDER[a.status] - ORDER[b.status] || (a.dueDay ?? '9').localeCompare(b.dueDay ?? '9') || a.name.localeCompare(b.name));
}

const shortDay = (day: string) => `${parseDay(day).getDate()} ${MONTH_SHORT[parseDay(day).getMonth()]}`;

/** "₹1,240 due 5 Jan · 3 days left", "₹1,240 overdue since 5 Jan", "Paid ₹1,240 on 3 Jan", "₹800 used · no bill yet". */
export function creditLine(s: CreditStatus, today: string): string {
  if (s.status === 'open') return `${formatRupees(s.unbilled)} used · no bill yet`;
  if (s.status === 'paid') return s.paidDay ? `Paid ${formatRupees(s.paid)} on ${shortDay(s.paidDay)}` : 'Paid';
  const left = round2(s.due - s.paid);
  if (s.status === 'overdue') return `${formatRupees(left)} overdue since ${shortDay(s.dueDay!)}`;
  if (s.paid > 0) return `${formatRupees(left)} left of ${formatRupees(s.due)}${s.dueDay ? ` · due ${shortDay(s.dueDay)}` : ''}`;
  if (!s.dueDay) return `${formatRupees(s.due)} bill · no due date in the SMS`;
  const days = daysBetween(today, s.dueDay);
  const when = days === 0 ? 'due today' : days === 1 ? '1 day left' : `${days} days left`;
  return `${formatRupees(s.due)} due ${shortDay(s.dueDay)} · ${when}`;
}

// ---------------------------------------------------------------- analysis

export interface CreditInsights {
  months: { month: string; spent: number; purchases: number }[]; // oldest first, months with nothing included
  totalSpent: number;
  purchases: number;
  averagePerMonth: number;   // over every month since tracking started (quiet months count as ₹0)
  averagePurchase: number;
  repaid: number;
  byProvider: { provider: CreditProvider; name: string; spent: number; purchases: number }[]; // biggest first
  topMerchants: { merchant: string; spent: number; purchases: number }[];                      // top 5
}

const nextMonth = (m: string) => {
  const [y, mo] = m.split('-').map(Number);
  return mo === 12 ? `${y + 1}-01` : `${y}-${pad(mo + 1)}`;
};

/** How much you buy on credit: per month, on average, per app and per shop. */
export function creditInsights(events: CreditEvent[], today: string): CreditInsights {
  const spends = events.filter((e) => e.kind === 'spend');
  const first = [CREDIT_START_DAY, ...spends.map((s) => s.day)].sort()[0];
  const months: CreditInsights['months'] = [];
  for (let m = monthKey(first); m <= monthKey(today); m = nextMonth(m)) {
    const these = spends.filter((s) => monthKey(s.day) === m);
    months.push({ month: m, spent: sum(these), purchases: these.length });
  }
  const totalSpent = sum(spends);
  const group = <K extends string>(key: (e: CreditEvent) => K) => {
    const map = new Map<K, { spent: number; purchases: number }>();
    for (const s of spends) {
      const g = map.get(key(s)) ?? { spent: 0, purchases: 0 };
      map.set(key(s), { spent: round2(g.spent + s.amount), purchases: g.purchases + 1 });
    }
    return [...map].sort((a, b) => b[1].spent - a[1].spent);
  };
  return {
    months,
    totalSpent,
    purchases: spends.length,
    averagePerMonth: months.length ? round2(totalSpent / months.length) : 0,
    averagePurchase: spends.length ? round2(totalSpent / spends.length) : 0,
    repaid: sum(dedupe(events).filter((e) => e.kind === 'repaid')),
    byProvider: group((e) => e.provider).map(([provider, g]) => ({ provider, name: PROVIDER_NAMES[provider], ...g })),
    topMerchants: group((e) => e.merchant ?? PROVIDER_NAMES[e.provider]).slice(0, 5).map(([merchant, g]) => ({ merchant, ...g })),
  };
}
