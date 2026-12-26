import { merchantKey } from './categories';
import { round } from './currency';
import { monthKey } from './dates';
import { buildDemo } from './demo';
import { allocate, findPaymentFor, monthsFromNow } from './finance';
import { insightsFor } from './plan';
import { createInitialState, uid } from './state';
import { getState, setState } from './store';
import type {
  Account, AppState, Bill, CategoryId, ForecastPrefs, Goal, IncomeSource, QuizAnswers, Transaction,
} from './types';

/* ---------------------------------------------------------- transactions */

const signed = (tx: Transaction): number => (tx.type === 'income' ? tx.amount : -tx.amount);

function moveBalance(accounts: Account[], accountId: string | undefined, delta: number): Account[] {
  if (!accountId || !delta) return accounts;
  return accounts.map((account) =>
    account.id === accountId ? { ...account, balance: round(account.balance + delta) } : account,
  );
}

function learn(rules: AppState['merchantRules'], tx: Transaction): AppState['merchantRules'] {
  const key = merchantKey(tx.merchant);
  return tx.type === 'expense' && key && rules[key] !== tx.category ? { ...rules, [key]: tx.category } : rules;
}

export type NewTransaction = Omit<Transaction, 'id'>;

export function addTransactions(items: NewTransaction[], { teach = false } = {}): Transaction[] {
  const added = items.map((item): Transaction => ({ ...item, id: uid(), amount: round(item.amount) }));
  setState((state) => ({
    ...state,
    transactions: [...state.transactions, ...added],
    accounts: added.reduce((accounts, tx) => moveBalance(accounts, tx.accountId, signed(tx)), state.accounts),
    merchantRules: teach ? added.reduce(learn, state.merchantRules) : state.merchantRules,
  }));
  return added;
}

export function updateTransaction(id: string, patch: Partial<NewTransaction>): void {
  setState((state) => {
    const old = state.transactions.find((tx) => tx.id === id);
    if (!old) return state;
    const next: Transaction = { ...old, ...patch, amount: round(patch.amount ?? old.amount) };
    const reverted = moveBalance(state.accounts, old.accountId, -signed(old));
    return {
      ...state,
      transactions: state.transactions.map((tx) => (tx.id === id ? next : tx)),
      accounts: moveBalance(reverted, next.accountId, signed(next)),
      merchantRules: learn(state.merchantRules, next),
    };
  });
}

/** Removes a transaction and gives its money back to the account it came from. */
export function deleteTransaction(id: string): void {
  setState((state) => {
    const old = state.transactions.find((tx) => tx.id === id);
    if (!old) return state;
    return {
      ...state,
      transactions: state.transactions.filter((tx) => tx.id !== id),
      accounts: moveBalance(state.accounts, old.accountId, -signed(old)),
      bills: state.bills.map((bill) =>
        Object.values(bill.paid).includes(id)
          ? { ...bill, paid: Object.fromEntries(Object.entries(bill.paid).filter(([, txId]) => txId !== id)) }
          : bill,
      ),
    };
  });
}

/* ----------------------------------------------------------------- bills */

export function saveBill(bill: Omit<Bill, 'id' | 'paid'> & { id?: string }): void {
  setState((state) => {
    const old = state.bills.find((item) => item.id === bill.id);
    const next: Bill = { ...bill, id: bill.id ?? uid(), amount: round(bill.amount), paid: old?.paid ?? {} };
    return { ...state, bills: old ? state.bills.map((item) => (item.id === next.id ? next : item)) : [...state.bills, next] };
  });
}

/** Past payments stay in the history: that money was really spent. */
export function deleteBill(id: string): void {
  setState((state) => ({ ...state, bills: state.bills.filter((bill) => bill.id !== id) }));
}

/**
 * Paying a bill logs it as spending. If auto-tracking already caught the payment, that
 * transaction is linked instead, so it is never counted twice.
 */
export function setBillPaid(id: string, paid: boolean, now: Date): 'logged' | 'linked' | 'unpaid' | null {
  const state = getState();
  const bill = state.bills.find((item) => item.id === id);
  const month = monthKey(now);
  if (!bill || Boolean(bill.paid[month]) === paid) return null;

  const setPaid = (txId: string | null): void =>
    setState((current) => ({
      ...current,
      bills: current.bills.map((item) => {
        if (item.id !== id) return item;
        const { [month]: _removed, ...rest } = item.paid;
        return { ...item, paid: txId ? { ...rest, [month]: txId } : rest };
      }),
    }));

  if (!paid) {
    const tx = state.transactions.find((item) => item.id === bill.paid[month]);
    // Only remove what this toggle created. A linked alert was a real payment.
    if (tx?.source === 'bill' || tx?.demo) deleteTransaction(tx.id);
    else if (tx) updateTransaction(tx.id, { billId: undefined, billMonth: undefined });
    setPaid(null);
    return 'unpaid';
  }

  const existing = findPaymentFor(bill, state.transactions, now);
  if (existing) {
    updateTransaction(existing.id, { billId: id, billMonth: month });
    setPaid(existing.id);
    return 'linked';
  }
  const [tx] = addTransactions([
    {
      type: 'expense', amount: bill.amount, merchant: bill.name, category: bill.category, date: now.toISOString(),
      billId: id, billMonth: month,
      // Paying a sample bill is practice: it must not move real money.
      ...(bill.demo ? { source: 'demo', demo: true } : { source: 'bill', accountId: state.prefs.defaultAccountId }),
    },
  ]);
  setPaid(tx!.id);
  return 'logged';
}

/* ------------------------------------------------------ accounts & goals */

export function saveAccount(account: Omit<Account, 'id'> & { id?: string }): void {
  setState((state) => {
    const next: Account = { ...account, id: account.id ?? uid(), balance: round(account.balance) };
    const exists = state.accounts.some((item) => item.id === next.id);
    return { ...state, accounts: exists ? state.accounts.map((item) => (item.id === next.id ? next : item)) : [...state.accounts, next] };
  });
}

export function deleteAccount(id: string): void {
  setState((state) => {
    const accounts = state.accounts.filter((account) => account.id !== id);
    if (!accounts.length) return state;
    const defaultAccountId = state.prefs.defaultAccountId === id ? accounts[0]!.id : state.prefs.defaultAccountId;
    return { ...state, accounts, prefs: { ...state.prefs, defaultAccountId } };
  });
}

export function saveGoal(goal: Omit<Goal, 'id' | 'demo'> & { id?: string }): void {
  setState((state) => {
    const next: Goal = { ...goal, id: goal.id ?? uid(), target: round(goal.target), saved: round(goal.saved) };
    const exists = state.goals.some((item) => item.id === next.id);
    return { ...state, goals: exists ? state.goals.map((item) => (item.id === next.id ? next : item)) : [...state.goals, next] };
  });
}

/** Whatever was saved goes back to the default account, except sample money. */
export function deleteGoal(id: string): void {
  setState((state) => {
    const goal = state.goals.find((item) => item.id === id);
    if (!goal) return state;
    return {
      ...state,
      goals: state.goals.filter((item) => item.id !== id),
      accounts: goal.demo ? state.accounts : moveBalance(state.accounts, state.prefs.defaultAccountId, goal.saved),
    };
  });
}

/** Moves money between an account and a goal. Negative amounts take money back out. */
export function contribute(goalId: string, amount: number, accountId: string): void {
  setState((state) => ({
    ...state,
    goals: state.goals.map((goal) => {
      if (goal.id !== goalId) return goal;
      const { demo: _demo, ...real } = goal;
      return { ...real, saved: Math.max(0, round(goal.saved + amount)) };
    }),
    accounts: moveBalance(state.accounts, accountId, -amount),
  }));
}

/* -------------------------------------------------------- plan & settings */

export const setPrefs = (patch: Partial<AppState['prefs']>): void =>
  setState((state) => ({ ...state, prefs: { ...state.prefs, ...patch } }));

export const setForecast = (patch: Partial<ForecastPrefs>): void =>
  setState((state) => ({ ...state, forecast: { ...state.forecast, ...patch } }), { lazy: true });

export function setBudget(budget: number, scaleLimits: boolean): void {
  setState((state) => ({
    ...state,
    budget: round(budget),
    limits: scaleLimits && Object.values(state.limits).some((limit) => limit > 0) ? allocate(round(budget), state.limits) : state.limits,
  }));
}

export const setLimit = (category: CategoryId, limit: number): void =>
  setState((state) => ({ ...state, limits: { ...state.limits, [category]: round(limit) } }));

export interface PlanDraft {
  currency: string;
  incomeSource: IncomeSource;
  income: number;
  balances: Record<string, number>;
  quiz: QuizAnswers;
  save: number;
  emergency: number;
  budget: number;
  limits: Record<CategoryId, number>;
}

/** keep: refresh the plan around existing data. reset: wipe everything first. */
export function applyPlan(draft: PlanDraft, mode: 'keep' | 'reset', now: Date): void {
  setState((current) => {
    const state: AppState = mode === 'reset' ? { ...createInitialState(), prefs: { ...createInitialState().prefs, theme: current.prefs.theme } } : current;
    const emergencyGoal = state.goals.find((goal) => goal.icon === 'shield' && !goal.demo);
    const insights = insightsFor({ ...draft, emergencySaved: emergencyGoal?.saved });
    const goals = [...state.goals];
    if (emergencyGoal) {
      goals[goals.indexOf(emergencyGoal)] = { ...emergencyGoal, target: insights.emergencyTarget || emergencyGoal.target };
    } else if (draft.emergency > 0 && insights.emergencyTarget > 0) {
      goals.unshift({
        id: uid(), name: 'Emergency Fund', icon: 'shield', target: insights.emergencyTarget, saved: 0,
        targetDate: monthsFromNow(now, Math.min(insights.monthsToEmergency ?? 12, 120)),
      });
    }
    return {
      ...state,
      onboarded: true,
      prefs: { ...state.prefs, currency: draft.currency },
      profile: {
        incomeSource: draft.incomeSource, monthlyIncome: round(draft.income), savePerMonth: round(draft.save),
        emergencyPerMonth: round(draft.emergency), quiz: draft.quiz, plannedAt: now.toISOString(),
      },
      budget: round(draft.budget),
      limits: draft.limits,
      accounts: state.accounts.map((account) =>
        account.id in draft.balances ? { ...account, balance: round(draft.balances[account.id]!) } : account,
      ),
      goals,
    };
  });
}

/* ------------------------------------------------------------- demo data */

export const hasDemo = (state: AppState): boolean =>
  state.transactions.some((tx) => tx.demo) || state.bills.some((bill) => bill.demo) || state.goals.some((goal) => goal.demo);

const withoutDemo = (state: AppState): AppState => ({
  ...state,
  transactions: state.transactions.filter((tx) => !tx.demo),
  bills: state.bills.filter((bill) => !bill.demo),
  goals: state.goals.filter((goal) => !goal.demo),
});

export const clearDemo = (): void => setState(withoutDemo);

export function loadDemo(now: Date): void {
  setState((current) => {
    const state = withoutDemo(current);
    const demo = buildDemo(state, now);
    return {
      ...state,
      transactions: [...state.transactions, ...demo.transactions],
      bills: [...state.bills, ...demo.bills],
      goals: [...state.goals, ...demo.goals],
    };
  });
}

export const resetAll = (): void =>
  setState((state) => ({ ...createInitialState(), prefs: { ...createInitialState().prefs, theme: state.prefs.theme } }));
