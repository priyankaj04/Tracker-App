// Money state, shared by the Money tab and the Budgets screen: useMoney().
//
// Same pattern as AppData: change the screen first (optimistic), then put the
// write in the outbox so it reaches Supabase even after being offline.
// Kept separate from AppData so the habit code doesn't grow every time money does.
import * as Crypto from 'expo-crypto';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import * as api from '../data/api';
import { fromGoal, fromSub, fromTxn } from '../data/mappers';
import { enqueue } from '../data/queue';
import { dayKey } from '../lib/time';
import type { Budget, SavingsGoal, Subscription, Transaction } from '../lib/types';
import { scheduleRenewalReminders } from '../notifications';
import { friendlyError } from '../lib/net';

interface MoneyValue {
  ready: boolean;
  error: string | null;     // e.g. "relation transactions does not exist" until 3_money.sql runs
  txns: Transaction[];      // newest first
  budgets: Budget[];
  goals: SavingsGoal[];
  subs: Subscription[];
  refresh: () => Promise<void>;
  saveTxn: (t: Omit<Transaction, 'id' | 'source'> & { id?: string; source?: string }) => Promise<void>;
  deleteTxn: (id: string) => Promise<void>;
  setBudget: (category: string, amount: number) => Promise<void>;
  saveGoal: (g: Omit<SavingsGoal, 'id'> & { id?: string }) => Promise<void>;
  saveSub: (s: Omit<Subscription, 'id'> & { id?: string }) => Promise<void>;
  deleteSub: (id: string) => Promise<void>;
}

const MoneyContext = createContext<MoneyValue | null>(null);

/** First day of last month, so "this month" and the month before are both loaded. */
function loadFrom(today: string) {
  const [y, m] = today.split('-').map(Number);
  const d = new Date(y, m - 2, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`;
}

const byDateDesc = (a: Transaction, b: Transaction) => b.txnDate.localeCompare(a.txnDate);

export function MoneyProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [txns, setTxns] = useState<Transaction[]>([]);
  const [budgets, setBudgets] = useState<Budget[]>([]);
  const [goals, setGoals] = useState<SavingsGoal[]>([]);
  const [subs, setSubs] = useState<Subscription[]>([]);

  const refresh = useCallback(async () => {
    try {
      const [t, b, g, s] = await Promise.all([
        api.fetchTransactions(loadFrom(dayKey())), api.fetchBudgets(), api.fetchGoals(), api.fetchSubscriptions(),
      ]);
      setTxns(t); setBudgets(b); setGoals(g); setSubs(s); setError(null);
    } catch (e) {
      setError(friendlyError(e, 'Could not load money'));
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    // refresh() only sets state after its network calls finish, so this doesn't re-render in a loop.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void refresh();
    const sub = AppState.addEventListener('change', (st) => { if (st === 'active') void refresh(); });
    return () => sub.remove();
  }, [refresh]);

  // Keep the "renews in 2 days" reminders in step with the list.
  useEffect(() => { if (ready) void scheduleRenewalReminders(subs).catch(() => {}); }, [ready, subs]);

  const saveTxn = useCallback(async (input: Omit<Transaction, 'id' | 'source'> & { id?: string; source?: string }) => {
    const t: Transaction = { ...input, id: input.id ?? Crypto.randomUUID(), source: input.source ?? 'manual' };
    setTxns((prev) => [t, ...prev.filter((x) => x.id !== t.id)].sort(byDateDesc));
    await enqueue({ kind: 'upsert', table: 'transactions', row: fromTxn(t), onConflict: 'id' });
  }, []);

  const deleteTxn = useCallback(async (id: string) => {
    setTxns((prev) => prev.filter((x) => x.id !== id));
    await enqueue({ kind: 'delete', table: 'transactions', id });
  }, []);

  const setBudget = useCallback(async (category: string, amount: number) => {
    setBudgets((prev) => [...prev.filter((b) => b.category !== category), { category, amount }]);
    await enqueue({ kind: 'upsert', table: 'budgets', row: { category, amount }, onConflict: 'user_id,category' });
  }, []);

  const saveGoal = useCallback(async (input: Omit<SavingsGoal, 'id'> & { id?: string }) => {
    const g: SavingsGoal = { ...input, id: input.id ?? Crypto.randomUUID() };
    setGoals((prev) => (prev.some((x) => x.id === g.id) ? prev.map((x) => (x.id === g.id ? g : x)) : [...prev, g]));
    await enqueue({ kind: 'upsert', table: 'savings_goals', row: fromGoal(g), onConflict: 'id' });
  }, []);

  const saveSub = useCallback(async (input: Omit<Subscription, 'id'> & { id?: string }) => {
    const s: Subscription = { ...input, id: input.id ?? Crypto.randomUUID() };
    setSubs((prev) => [...prev.filter((x) => x.id !== s.id), s].sort((a, b) => a.nextDate.localeCompare(b.nextDate)));
    await enqueue({ kind: 'upsert', table: 'subscriptions', row: fromSub(s), onConflict: 'id' });
  }, []);

  const deleteSub = useCallback(async (id: string) => {
    setSubs((prev) => prev.filter((x) => x.id !== id));
    await enqueue({ kind: 'delete', table: 'subscriptions', id });
  }, []);

  const value: MoneyValue = { ready, error, txns, budgets, goals, subs, refresh, saveTxn, deleteTxn, setBudget, saveGoal, saveSub, deleteSub };
  return <MoneyContext.Provider value={value}>{children}</MoneyContext.Provider>;
}

export function useMoney(): MoneyValue {
  const ctx = useContext(MoneyContext);
  if (!ctx) throw new Error('useMoney must be used inside <MoneyProvider>');
  return ctx;
}
