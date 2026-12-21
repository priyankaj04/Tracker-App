// Shapes of the data the app works with.
// Each type mirrors one table in supabase/schema.sql, but in camelCase,
// because that's the usual naming style in TypeScript.

export type CoachId = 'monica' | 'rachel' | 'phoebe' | 'joey' | 'chandler' | 'ross';
export type LogType = 'tap' | 'amount' | 'timer';

export interface Profile {
  id: string;
  displayName: string;
  wakeTime: string;  // "06:30"
  sleepTime: string; // "23:30"
  weekendWakeTime: string | null; // Sat/Sun; null = same as weekdays
  goals: string | null;
  targetWeight: number | null;    // kg
  onboarded: boolean;             // false = show the setup quiz
  // Phase 3 part 2 (3_more.sql); defaults used until that runs
  createdAt: string | null;       // when you started: Break day passes only cover days after this
  sounds: boolean;                // ding when you log
  useCalendar: boolean;           // phone calendar events block time in the plan
  dsaWeeklyTarget: number;        // coding problems a week (internship tracker)
  auto: AutoSettings;             // automatic logging (3_auto.sql)
}

/** Which automatic sources are on, and which habit each kind of health data goes to. */
export interface AutoSettings {
  health?: { on: boolean; exercise?: string | null; steps?: string | null; sleep?: string | null; weight?: string | null };
  sms?: { on: boolean };
  gmail?: { on: boolean; email?: string | null };
}

export interface Habit {
  id: string;
  name: string;
  logType: LogType;
  unit: string;               // "min", "reps", "kg"...
  goalAmount: number | null;
  daysPerWeek: number;
  coach: CoachId;
  preferredTime: string | null; // "07:00"
  durationMin: number;
  miniVersion: string | null;
  sortOrder: number;
  priority: boolean; // never switched to mini on a low-energy day
}

export interface FixedBlock {
  id: string;
  label: string;
  weekdays: number[]; // 0 = Sunday
  startTime: string;
  endTime: string;
}

export interface PlanItem {
  habitId: string;
  start: number;    // minutes after midnight, e.g. 420 = 7:00 AM
  duration: number; // minutes
  mini?: boolean;   // worked out from today's check-in (see effectiveItems); never saved in a plan
}

export interface DayPlan {
  id: string;
  planDate: string; // "2026-12-16"
  version: number;
  source: 'auto' | 'user';
  items: PlanItem[];
  createdAt: string;
}

export interface LogEntry {
  id: string;
  habitId: string;
  logDate: string;   // local day it counts for
  loggedAt: string;  // ISO timestamp
  amount: number | null;
  durationSec: number | null;
  note: string | null;
  cups: number;
  source: 'manual' | 'timer' | 'reminder' | 'health';
  isMini: boolean;  // the mini version was done
}

export type Energy = 'drained' | 'low' | 'okay' | 'great';

export interface Checkin {
  day: string; // "2026-12-16"
  energy: Energy;
  useMini: boolean; // on a Drained/Low morning: true = "Use this plan", false = "Keep full plan"
}

export interface Sticker {
  id: string;
  path: string;          // where the image sits in the 'stickers' storage bucket
  season: number | null; // optional season tag, 1-10
  title: string | null;
  creator: string | null;
  license: string | null;
  sourceUrl: string | null;
  createdAt: string;
}

// ---- Money (Phase 3) ----
export type TxnKind = 'expense' | 'income';
export interface Transaction {
  id: string;         // made on the phone
  kind: TxnKind;
  amount: number;     // always positive; `kind` says which way it went
  category: string;
  note: string | null;
  txnDate: string;    // local "YYYY-MM-DD"
  source: string;     // 'manual' for now
}
/**
 * Pay later / credit apps (LazyPay, Snapmint, Slice), read from SMS.
 *   spend  = you bought something on credit (also saved as an expense that day)
 *   bill   = a bill or EMI reminder: how much and by when
 *   repaid = you paid it back (never counted as spending again)
 */
export type CreditProvider = 'lazypay' | 'snapmint' | 'slice';
export type CreditKind = 'spend' | 'bill' | 'repaid';
export interface CreditEvent {
  id: string;               // made on the phone
  provider: CreditProvider;
  kind: CreditKind;
  amount: number;
  day: string;              // local "YYYY-MM-DD" the SMS arrived
  dueDay: string | null;    // bills only
  merchant: string | null;  // spends only
  extId: string;            // "sms:123", "gm:abc" or "manual:<id>": each message is saved once
  source: 'sms' | 'gmail' | 'manual';
}
/** A standing monthly limit for one category. */
export interface Budget { category: string; amount: number }
export interface SavingsGoal { id: string; name: string; target: number; saved: number }
export type SubCycle = 'monthly' | 'yearly' | 'once';
export interface Subscription { id: string; name: string; amount: number; cycle: SubCycle; nextDate: string }

// ---- Café, modes, goals, progress, internship (Phase 3 part 2) ----
export interface Reward { id: string; name: string; cost: number }
export interface Purchase { id: string; rewardId: string | null; name: string; cups: number; kind: 'treat' | 'pass'; createdAt: string }
export type ModeKind = 'exam' | 'travel' | 'sick';
export interface Mode { id: string; kind: ModeKind; fromDay: string; toDay: string }
export type GoalKind = 'weight' | 'count' | 'checklist';
export interface GoalItem { text: string; done: boolean }
export interface Goal {
  id: string; kind: GoalKind; title: string; target: number | null; progress: number;
  dueDate: string | null; habitId: string | null; items: GoalItem[];
}
export interface ProgressPhoto { id: string; habitId: string | null; path: string; caption: string | null; takenOn: string }
export type Difficulty = 'easy' | 'medium' | 'hard';
export interface DsaProblem { id: string; difficulty: Difficulty; solvedOn: string }
export interface Project { id: string; name: string; progress: number }
export type AppStage = 'wishlist' | 'applied' | 'interview' | 'offer' | 'rejected';
export interface Application { id: string; company: string; role: string; stage: AppStage; stageDate: string }
