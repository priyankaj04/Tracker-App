// Automatic logging rules, as pure functions (tested in scripts/test-logic.ts).
//   parseBankSms     "Rs.420.00 debited from A/c XX12 to ZOMATO on 16-12-26" → ₹420 expense, Zomato, Food
//   parseReceipt     a receipt email's sender, subject and preview → ₹649 Spotify, Bills
//   parseEmail       bank alert emails (read like an SMS) or receipts
//   guessCategory    merchant/text → one of the Money categories
//   healthToLogs     Health Connect records → logs for the habits you picked
// Reading the phone (SMS, Health Connect, Gmail) happens in src/data/auto.ts.
import type { Habit, TxnKind } from '../lib/types';

export type AutoSource = 'health' | 'sms' | 'gmail';

export interface FoundMoney { amount: number; merchant: string; kind: TxnKind; category: string; subscription: boolean }

// ---------------------------------------------------------------- categories

const CATEGORY_WORDS: [string, RegExp][] = [
  ['Food', /zomato|swiggy|domino|pizza|mcdonald|kfc|burger|cafe|café|coffee|starbucks|restaurant|food|eat|bakery|blinkit|zepto|instamart|bigbasket|grocer|dunzo|chai/i],
  ['Transport', /uber|ola\b|rapido|metro|irctc|railway|redbus|petrol|fuel|indian ?oil|hpcl|bpcl|fastag|parking|cab|auto ?ride|namma yatri/i],
  ['Bills', /netflix|spotify|prime|hotstar|youtube|apple\.com|google ?(one|play)|jio|airtel|\bvi\b|vodafone|bsnl|electricity|bescom|broadband|recharge|bill|rent|insurance|icloud|subscription/i],
  ['Courses', /udemy|coursera|leetcode|unacademy|byju|skillshare|edx|course|book|kindle|exam|college|fees|tuition/i],
  ['Gym', /gym|cult\.?fit|cultfit|fitness|yoga|decathlon|protein|sports/i],
  ['Shopping', /amazon|flipkart|myntra|ajio|meesho|nykaa|shop|store|mall|mart\b/i],
  ['Fun', /bookmyshow|pvr|inox|movie|cinema|game|steam|concert|event|party|bar\b|pub\b/i],
];

export function guessCategory(text: string): string {
  for (const [cat, re] of CATEGORY_WORDS) if (re.test(text)) return cat;
  return 'Other';
}

const SUBSCRIPTION = /netflix|spotify|prime|hotstar|youtube premium|icloud|google one|subscription|renew|membership|monthly plan|auto-?pay|mandate/i;

// ---------------------------------------------------------------- bank SMS

const AMOUNT = /(?:rs\.?|inr|₹)\s?([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i;
const DEBIT = /\b(debited|spent|paid|sent|purchase|withdrawn|dr\.?|debit)\b/i;
const CREDIT = /\b(credited|received|deposited|cr\.?|credit(?:ed)?)\b/i;
// Messages that mention money but aren't a payment that happened.
const IGNORE = /\b(otp|one time password|will be debited|is due|due on|due date|requested|request|reminder|offer|win|cashback of|declined|failed|unsuccessful|reversed|refund initiated|e-?mandate.*(registered|created))\b/i;

/** Tidy a merchant name: "ZOMATO LTD." → "Zomato", "swiggy.instamart@axl" → "Swiggy". */
export function cleanMerchant(raw: string): string {
  let m = raw.trim();
  if (m.includes('@')) m = m.split('@')[0]; // a UPI address: keep the name part
  m = m.replace(/[._-]+/g, ' ').replace(/\b(pvt|ltd|limited|private|india|payments?|technologies|tech|online|services?)\b\.?/gi, '');
  m = m.replace(/[^A-Za-z0-9&' ]/g, ' ').replace(/\s+/g, ' ').trim();
  const first = m.split(' ').slice(0, 3).join(' ');
  if (!first) return 'Payment';
  return first.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
}

/**
 * Reads one bank SMS. Returns null for anything that isn't a payment that went through
 * (OTPs, reminders, offers, failed payments).
 */
export function parseBankSms(body: string): FoundMoney | null {
  if (IGNORE.test(body)) return null;
  const a = AMOUNT.exec(body);
  if (!a) return null;
  const amount = Number(a[1].replace(/,/g, ''));
  if (!(amount > 0) || amount > 10_00_000) return null;
  const debit = DEBIT.test(body);
  const credit = CREDIT.test(body);
  if (!debit && !credit) return null;
  // "debited ... and credited to X" is still a payment out: debit wins.
  const kind: TxnKind = debit ? 'expense' : 'income';
  const who = kind === 'expense'
    ? /(?:\bto|\bat|\btowards|\bVPA|\binfo:?)\s+([A-Za-z0-9@._&' -]{2,40}?)(?=\s+(?:on|via|ref|upi|using|from|avl|bal|for|by|dated|with)\b|[.,;(]|$)/i.exec(body)
    : /(?:\bfrom|\bby)\s+([A-Za-z0-9@._&' -]{2,40}?)(?=\s+(?:on|via|ref|upi|avl|bal|to|dated|with)\b|[.,;(]|$)/i.exec(body);
  const merchant = cleanMerchant(who?.[1] ?? (kind === 'expense' ? 'Payment' : 'Money in'));
  const category = kind === 'income' ? 'Other' : guessCategory(`${merchant} ${body}`);
  return { amount, merchant, kind, category, subscription: SUBSCRIPTION.test(body) };
}

/** Bank SMS come from short sender ids like "AX-HDFCBK" or "VM-SBIUPI", never from a phone number. */
export const looksLikeBankSender = (address: string) => /^[A-Z]{2}-[A-Z0-9]{3,9}(-[A-Z])?$/i.test(address.trim()) || /bank|upi|hdfc|icici|sbi|axis|kotak|paytm|phonepe|gpay|yesbnk|idfc/i.test(address);

// ---------------------------------------------------------------- receipt emails

/** "Spotify <no-reply@spotify.com>" → "Spotify". */
export function senderName(from: string): string {
  const name = /^\s*"?([^"<]+?)"?\s*</.exec(from)?.[1] ?? from.replace(/<.*>/, '').trim();
  const domain = /@([a-z0-9-]+)\./i.exec(from)?.[1];
  const raw = name && !/@/.test(name) && !/^(no-?reply|noreply|receipts?|billing|payments?)$/i.test(name) ? name : domain ?? 'Receipt';
  return cleanMerchant(raw);
}

const RECEIPT = /receipt|invoice|order (confirmed|confirmation|placed)|payment (successful|received|confirmation)|your (order|payment|subscription)|thank(s| you) for (your )?(order|payment|purchase)|renewal|charged|billed/i;
const NOT_A_PAYMENT = /refund|cancel(l)?ed|failed|declined|statement is ready|offer|sale|% off|deal|wishlist|cart/i;

/** A receipt email (sender, subject, the short preview) → money spent, or null. */
export function parseReceipt(from: string, subject: string, snippet: string): FoundMoney | null {
  const text = `${subject} ${snippet}`;
  if (!RECEIPT.test(text) || NOT_A_PAYMENT.test(subject)) return null;
  const a = AMOUNT.exec(text);
  if (!a) return null;
  const amount = Number(a[1].replace(/,/g, ''));
  if (!(amount > 0) || amount > 10_00_000) return null;
  const merchant = senderName(from);
  return { amount, merchant, kind: 'expense', category: guessCategory(`${merchant} ${text}`), subscription: SUBSCRIPTION.test(`${merchant} ${text}`) };
}

/** Bank alert emails ("INR 50.00 has been DEBITED ... to RAVI") read like a bank SMS. */
const BANK_ALERT = /\b(debited|credited)\b/i;

/**
 * Any email → money, or null. A bank's transaction alert is read with the bank SMS
 * rules (the payee becomes the note); everything else must look like a receipt.
 */
export function parseEmail(from: string, subject: string, snippet: string): FoundMoney | null {
  const text = `${subject} ${snippet}`;
  if (looksLikeBankSender(from) && BANK_ALERT.test(text)) {
    const found = parseBankSms(text);
    if (found) return found;
  }
  return parseReceipt(from, subject, snippet);
}

// ---------------------------------------------------------------- Health Connect

export type HealthKind = 'exercise' | 'steps' | 'sleep' | 'weight';
export interface HealthItem {
  extId: string;          // the record id (or "steps:2026-12-16" for a day's total)
  kind: HealthKind;
  day: string;            // local day it counts for
  at: string;             // ISO time it ended
  minutes?: number;       // exercise / sleep
  steps?: number;
  kg?: number;
  title?: string;
}
export type HealthMap = Partial<Record<HealthKind, string>>; // kind → habit id

/** Pick a likely habit for each kind of health data (you can change it in Automatic logging). */
export function guessHealthMap(habits: Habit[]): HealthMap {
  const find = (re: RegExp, unit?: string) => habits.find((h) => re.test(h.name) || (unit ? h.unit === unit : false))?.id;
  return {
    exercise: find(/gym|workout|exercise|run|badminton|sport|yoga|walk/i),
    steps: habits.find((h) => h.unit === 'steps')?.id ?? find(/step/i),
    sleep: find(/sleep/i),
    weight: habits.find((h) => h.unit === 'kg')?.id ?? find(/weight/i),
  };
}

export interface AutoLog { extId: string; habitId: string; day: string; at: string; amount: number | null; durationSec: number | null; label: string }

/**
 * Health records → logs. Rules:
 *  - exercise: at least 10 minutes, logged as a timed session
 *  - steps: one log per finished day, only if 1,000+ steps (today's total waits until tomorrow)
 *  - sleep: at least 3 hours, counted on the day you woke up
 *  - weight: as it is, in kg (one decimal)
 * Kinds with no habit picked are skipped.
 */
export function healthToLogs(items: HealthItem[], map: HealthMap, habitsById: Record<string, Habit>, today: string): AutoLog[] {
  const out: AutoLog[] = [];
  for (const it of items) {
    const habitId = map[it.kind];
    const h = habitId ? habitsById[habitId] : undefined;
    if (!h) continue;
    if (it.kind === 'exercise' && (it.minutes ?? 0) >= 10) {
      const m = Math.round(it.minutes!);
      out.push({ extId: it.extId, habitId: h.id, day: it.day, at: it.at, amount: h.unit === 'min' ? m : null, durationSec: m * 60, label: `${h.name} · ${m} min` });
    } else if (it.kind === 'steps' && it.day < today && (it.steps ?? 0) >= 1000) {
      out.push({ extId: it.extId, habitId: h.id, day: it.day, at: it.at, amount: it.steps!, durationSec: null, label: `${h.name} · ${it.steps!.toLocaleString('en-IN')} steps` });
    } else if (it.kind === 'sleep' && (it.minutes ?? 0) >= 180) {
      const m = Math.round(it.minutes!);
      const hours = Math.round((m / 60) * 10) / 10;
      out.push({ extId: it.extId, habitId: h.id, day: it.day, at: it.at, amount: h.unit === 'min' ? m : h.unit === 'hours' || h.unit === 'h' ? hours : null, durationSec: null, label: `${h.name} · ${hours} h` });
    } else if (it.kind === 'weight' && it.kg && it.kg > 20 && it.kg < 300) {
      const kg = Math.round(it.kg * 10) / 10;
      out.push({ extId: it.extId, habitId: h.id, day: it.day, at: it.at, amount: kg, durationSec: null, label: `${h.name} · ${kg} kg` });
    }
  }
  return out;
}

/** Money found by SMS or Gmail → a short label for the Inbox: "−₹420 · Zomato". */
export const moneyLabel = (m: FoundMoney) => `${m.kind === 'expense' ? '−' : '+'}₹${m.amount.toLocaleString('en-IN')} · ${m.merchant}`;

/**
 * The same payment often arrives twice (a bank SMS and a receipt email).
 * true if `a` matches something already found: same amount, within 2 days.
 */
export function isSamePayment(a: { amount: number; day: string }, b: { amount: number; day: string }): boolean {
  if (Math.abs(a.amount - b.amount) > 0.009) return false;
  const diff = Math.abs(new Date(`${a.day}T12:00:00`).getTime() - new Date(`${b.day}T12:00:00`).getTime()) / 86400000;
  return diff <= 2;
}

// ---------------------------------------------------------------- steps card + timing

/** Home's steps card: today's total against the steps habit's goal (8,000 if it has none). */
export function stepsSummary(steps: number, goal: number | null | undefined) {
  const target = goal && goal > 0 ? goal : 8000;
  return { steps, goal: target, progress: Math.min(1, steps / target), left: Math.max(0, target - steps), reached: steps >= target };
}

/**
 * Which sources to read now. Health Connect is quick and on the phone, so it's read every
 * time you come back to the app (at most once a minute): a workout you just saved in
 * another app shows up straight away. SMS and Gmail wait 10 minutes between reads.
 */
export function syncDue(last: { health: number; money: number }, now: number) {
  return { health: now - last.health >= 60_000, money: now - last.money >= 10 * 60_000 };
}
