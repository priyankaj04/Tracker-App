// Internship prep numbers (mockup 18). Pure functions.
import type { AppStage, Application, DsaProblem } from '../lib/types';
import { mondayOf } from './insights';

export function dsaSummary(problems: DsaProblem[], today: string) {
  const monday = mondayOf(today);
  const by = { easy: 0, medium: 0, hard: 0 };
  for (const p of problems) by[p.difficulty] += 1;
  return { total: problems.length, ...by, thisWeek: problems.filter((p) => p.solvedOn >= monday && p.solvedOn <= today).length };
}

export const STAGES: AppStage[] = ['wishlist', 'applied', 'interview', 'offer'];

/** How many applications sit in each stage (rejected ones are counted in the total only). */
export function pipeline(apps: Application[]): Record<AppStage, number> {
  const out: Record<AppStage, number> = { wishlist: 0, applied: 0, interview: 0, offer: 0, rejected: 0 };
  for (const a of apps) out[a.stage] += 1;
  return out;
}
