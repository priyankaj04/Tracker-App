// "Export my data" (Settings): every log, plan and money entry as CSV files,
// handed to Android's share sheet (save to Drive, email it to yourself, ...).
// Reads only: nothing in Supabase changes.
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { supabase } from '../lib/supabase';

/** Quote a value for CSV: wrap in "..." and double any " inside. */
const cell = (v: unknown) => {
  if (v === null || v === undefined) return '';
  const text = typeof v === 'object' ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
};

function toCsv(rows: Record<string, unknown>[]): string {
  if (!rows.length) return '';
  const cols = Object.keys(rows[0]).filter((c) => c !== 'user_id');
  return [cols.join(','), ...rows.map((r) => cols.map((c) => cell(r[c])).join(','))].join('\n');
}

/** Every row of a table, 1000 at a time (Supabase returns at most 1000 per request). */
async function all(table: string, order: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase.from(table).select('*').order(order).range(from, from + 999);
    if (error) {
      if (out.length === 0 && /does not exist|schema cache/i.test(error.message)) return []; // table not set up yet
      throw new Error(error.message);
    }
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

/** Builds one CSV file per table, then opens the share sheet for the first and lists the rest. */
export async function exportMyData(): Promise<number> {
  const tables: [string, string][] = [
    ['habits', 'sort_order'], ['logs', 'logged_at'], ['day_plans', 'plan_date'], ['checkins', 'day'],
    ['transactions', 'txn_date'], ['budgets', 'category'], ['savings_goals', 'created_at'], ['subscriptions', 'next_date'],
  ];
  const parts: string[] = [];
  let count = 0;
  for (const [t, order] of tables) {
    const rows = await all(t, order);
    count += rows.length;
    if (rows.length) parts.push(`# ${t}\n${toCsv(rows)}`);
  }
  // One file with a "# table" header before each section keeps sharing to a single tap.
  const file = new File(Paths.cache, `show-up-export-${new Date().toISOString().slice(0, 10)}.csv`);
  if (file.exists) file.delete();
  file.create();
  file.write(parts.join('\n\n'));
  if (!(await Sharing.isAvailableAsync())) throw new Error('Sharing is not available on this phone');
  await Sharing.shareAsync(file.uri, { mimeType: 'text/csv', dialogTitle: 'Your Show Up data' });
  return count;
}
