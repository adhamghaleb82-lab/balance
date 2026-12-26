import { CATEGORY_IDS } from './categories';
import { round } from './currency';
import { DAY, addDays, dayKey, daysBetween, daysInMonth, fromDayKey, monthKey, startOfDay, startOfMonth, startOfWeek } from './dates';
import type { AppState, Bill, CategoryId, Goal, Timeframe, Transaction } from './types';

export const sum = (values: number[]): number => round(values.reduce((total, value) => total + value, 0));

/* ---------------------------------------------------------------- ranges */

export interface Range {
  start: Date;
  end: Date;
}

export function rangeFor(timeframe: Timeframe, now: Date): Range {
  const today = startOfDay(now);
  switch (timeframe) {
    case 'today':
      return { start: today, end: addDays(today, 1) };
    case 'week': {
      const start = startOfWeek(now);
      return { start, end: addDays(start, 7) };
    }
    case 'month':
      return { start: startOfMonth(now), end: new Date(now.getFullYear(), now.getMonth() + 1, 1) };
    case 'year':
      return { start: new Date(now.getFullYear(), 0, 1), end: new Date(now.getFullYear() + 1, 0, 1) };
  }
}

/** The previous period up to the same point in time, so a half-finished week compares fairly. */
export function previousRange(timeframe: Timeframe, now: Date): Range {
  const { start } = rangeFor(timeframe, now);
  switch (timeframe) {
    case 'today':
      return { start: addDays(start, -1), end: addDays(now, -1) };
    case 'week':
      return { start: addDays(start, -7), end: addDays(now, -7) };
    case 'month': {
      const from = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const day = Math.min(now.getDate(), daysInMonth(from));
      return { start: from, end: new Date(from.getFullYear(), from.getMonth(), day, now.getHours(), now.getMinutes()) };
    }
    case 'year': {
      const from = new Date(now.getFullYear() - 1, 0, 1);
      const day = Math.min(now.getDate(), daysInMonth(new Date(from.getFullYear(), now.getMonth(), 1)));
      return { start: from, end: new Date(from.getFullYear(), now.getMonth(), day, now.getHours(), now.getMinutes()) };
    }
  }
}

const within = (tx: Transaction, { start, end }: Range): boolean => {
  const time = new Date(tx.date).getTime();
  return time >= start.getTime() && time < end.getTime();
};

export const expensesIn = (transactions: Transaction[], range: Range): Transaction[] =>
  transactions.filter((tx) => tx.type === 'expense' && within(tx, range));

export interface CategoryTotal {
  category: CategoryId;
  amount: number;
  share: number;
  count: number;
}

/** Largest first. Categories without spending are left out. */
export function totalsByCategory(expenses: Transaction[]): CategoryTotal[] {
  const total = sum(expenses.map((tx) => tx.amount));
  return CATEGORY_IDS.map((category) => {
    const own = expenses.filter((tx) => tx.category === category);
    const amount = sum(own.map((tx) => tx.amount));
    return { category, amount, share: total ? amount / total : 0, count: own.length };
  })
    .filter((entry) => entry.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

export interface Bucket {
  label: string;
  /** Shown under the axis. Empty when the axis would be too crowded. */
  tick: string;
  amount: number;
  future: boolean;
}

const WEEKDAY = new Intl.DateTimeFormat('en-US', { weekday: 'long' });
const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' });
const DATE = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** Spending over time for the hero chart: 3-hour blocks, days, or months. */
export function bucketsFor(timeframe: Timeframe, expenses: Transaction[], now: Date): Bucket[] {
  const { start, end } = rangeFor(timeframe, now);
  const collect = (count: number, indexOf: (date: Date) => number, describe: (index: number) => Omit<Bucket, 'amount'>): Bucket[] => {
    const amounts = new Array<number>(count).fill(0);
    for (const tx of expenses) {
      const index = indexOf(new Date(tx.date));
      if (index >= 0 && index < count) amounts[index]! += tx.amount;
    }
    return amounts.map((amount, index) => ({ ...describe(index), amount: round(amount) }));
  };
  const hour = (value: number): string => `${value % 12 || 12} ${value % 24 < 12 ? 'AM' : 'PM'}`;

  if (timeframe === 'today') {
    return collect(8, (date) => Math.floor(date.getHours() / 3), (index) => ({
      label: `${hour(index * 3)} to ${hour(index * 3 + 3)}`,
      tick: index % 2 === 0 ? hour(index * 3) : '',
      future: index * 3 > now.getHours(),
    }));
  }
  if (timeframe === 'year') {
    return collect(12, (date) => date.getMonth(), (index) => {
      const name = MONTH.format(new Date(now.getFullYear(), index, 1));
      return { label: name, tick: name[0]!, future: index > now.getMonth() };
    });
  }
  const count = daysBetween(start, end);
  return collect(count, (date) => daysBetween(start, date), (index) => {
    const day = addDays(start, index);
    return {
      label: DATE.format(day),
      tick: timeframe === 'week' ? WEEKDAY.format(day).slice(0, 3) : index % 7 === 0 ? String(index + 1) : '',
      future: day > now,
    };
  });
}

/* ---------------------------------------------------------------- budget */

export interface BudgetStatus {
  budget: number;
  spent: number;
  remaining: number;
  /** Bills due this month that have not been paid yet. */
  reserved: number;
  /** Counting today. */
  daysLeft: number;
  /** What can be spent per day without touching the money kept for bills. */
  safePerDay: number;
  ratio: number;
  /** Share of the month that has passed. */
  elapsed: number;
}

export function budgetStatus(state: AppState, now: Date): BudgetStatus {
  const spent = sum(expensesIn(state.transactions, rangeFor('month', now)).map((tx) => tx.amount));
  const reserved = billTotals(state, now).unpaid;
  const remaining = round(state.budget - spent);
  const daysLeft = daysInMonth(now) - now.getDate() + 1;
  return {
    budget: state.budget,
    spent,
    remaining,
    reserved,
    daysLeft,
    safePerDay: Math.max(0, round((remaining - reserved) / daysLeft)),
    ratio: state.budget > 0 ? spent / state.budget : spent > 0 ? 1.01 : 0,
    elapsed: now.getDate() / daysInMonth(now),
  };
}

export type Health = 'good' | 'close' | 'over';
export const healthOf = (ratio: number): Health => (ratio > 1 ? 'over' : ratio >= 0.8 ? 'close' : 'good');

/** Splits an amount by weight and always adds up to exactly the amount. */
export function allocate(total: number, weights: Record<CategoryId, number>): Record<CategoryId, number> {
  const weightSum = CATEGORY_IDS.reduce((acc, id) => acc + Math.max(0, weights[id]), 0);
  // Friendly steps: 5 for a budget of 1,000, 50 for 10,000...
  const step = total >= 100 ? Math.max(1, 10 ** Math.floor(Math.log10(total) - 2) * 0.5) : 0;
  const result = Object.fromEntries(
    CATEGORY_IDS.map((id) => {
      const exact = weightSum > 0 ? (total * Math.max(0, weights[id])) / weightSum : 0;
      return [id, step >= 1 ? Math.floor(exact / step) * step : round(exact)];
    }),
  ) as Record<CategoryId, number>;
  const largest = CATEGORY_IDS.reduce((best, id) => (result[id] > result[best] ? id : best), 'other' as CategoryId);
  result[largest] = round(result[largest] + total - sum(Object.values(result)));
  return result;
}

/* ----------------------------------------------------------------- bills */

export function dueDate(bill: Bill, now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), Math.min(bill.dueDay, daysInMonth(now)));
}

export const isPaid = (bill: Bill, now: Date): boolean => Boolean(bill.paid[monthKey(now)]);

export function billTotals(state: Pick<AppState, 'bills'>, now: Date): { total: number; paid: number; unpaid: number } {
  const total = sum(state.bills.map((bill) => bill.amount));
  const paid = sum(state.bills.filter((bill) => isPaid(bill, now)).map((bill) => bill.amount));
  return { total, paid, unpaid: round(total - paid) };
}

export function billStatus(bill: Bill, now: Date): { label: string; tone: 'paid' | 'overdue' | 'soon' | 'later' } {
  if (isPaid(bill, now)) return { label: 'Paid', tone: 'paid' };
  const days = daysBetween(now, dueDate(bill, now));
  if (days < 0) return { label: `${-days} ${days === -1 ? 'day' : 'days'} overdue`, tone: 'overdue' };
  if (days === 0) return { label: 'Due today', tone: 'soon' };
  return { label: days === 1 ? 'Due tomorrow' : `Due in ${days} days`, tone: days <= 3 ? 'soon' : 'later' };
}

/** A payment that auto-tracking already logged, so marking the bill paid does not count it twice. */
export function findPaymentFor(bill: Bill, transactions: Transaction[], now: Date): Transaction | undefined {
  const name = bill.name.toLowerCase();
  return expensesIn(transactions, rangeFor('month', now)).find((tx) => {
    if (tx.billId || Math.abs(tx.amount - bill.amount) > bill.amount * 0.02) return false;
    const merchant = tx.merchant.toLowerCase();
    return merchant.length > 2 && (merchant.includes(name) || name.includes(merchant));
  });
}

/* ------------------------------------------------------------- net worth */

export function netWorth(state: Pick<AppState, 'accounts' | 'goals'>): { total: number; accounts: number; goals: number } {
  const accounts = sum(state.accounts.map((account) => account.balance));
  const goals = sum(state.goals.map((goal) => goal.saved));
  return { total: round(accounts + goals), accounts, goals };
}

export interface GoalPace {
  progress: number;
  remaining: number;
  done: boolean;
  daysLeft: number | null;
  /** Needed per month to finish on time. null without a date or once done. */
  perMonth: number | null;
}

export function goalPace(goal: Goal, now: Date): GoalPace {
  const remaining = Math.max(0, round(goal.target - goal.saved));
  const daysLeft = goal.targetDate ? daysBetween(now, fromDayKey(goal.targetDate)) : null;
  const done = remaining === 0;
  return {
    progress: goal.target > 0 ? Math.min(1, goal.saved / goal.target) : 0,
    remaining,
    done,
    daysLeft,
    perMonth: done || daysLeft === null || daysLeft <= 0 ? null : round(remaining / Math.max(1, daysLeft / 30.44)),
  };
}

/* -------------------------------------------------------------- forecast */

export interface ForecastPoint {
  /** Years from now. */
  year: number;
  contributed: number;
  total: number;
}

export interface ForecastInput {
  start: number;
  monthly: number;
  /** Percent per year. */
  rate: number;
  years: number;
}

/** Monthly compounding; each month's saving is added at the end of the month. */
export function forecastAt({ start, monthly, rate }: ForecastInput, months: number): ForecastPoint {
  const r = rate / 100 / 12;
  const growth = (1 + r) ** months;
  // Debt does not earn interest.
  const base = start > 0 ? start * growth : start;
  const saved = r === 0 ? monthly * months : (monthly * (growth - 1)) / r;
  return { year: months / 12, contributed: start + monthly * months, total: base + saved };
}

/** One point per year, starting today. */
export const forecastSeries = (input: ForecastInput): ForecastPoint[] =>
  Array.from({ length: input.years + 1 }, (_, year) => forecastAt(input, year * 12));

export const planMonthly = (state: Pick<AppState, 'profile'>): number =>
  round(state.profile.savePerMonth + state.profile.emergencyPerMonth);

export function forecastInput(state: AppState): ForecastInput {
  const { years, mode, savingsRate, investedRate, monthly } = state.forecast;
  return {
    start: netWorth(state).total,
    monthly: monthly ?? planMonthly(state),
    rate: mode === 'invested' ? investedRate : savingsRate,
    years,
  };
}

/** Clean axis ticks: 0, 250K, 500K... */
export function niceTicks(min: number, max: number, count = 4): number[] {
  const span = max - min || Math.abs(max) || 1;
  const rough = span / count;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = ([1, 2, 2.5, 5, 10].find((factor) => factor * power >= rough) ?? 10) * power;
  const ticks: number[] = [];
  for (let value = Math.floor(min / step) * step; value < max + step * 0.999; value += step) ticks.push(round(value));
  return ticks;
}

/** Transactions newest first, grouped by local day. */
export function groupByDay(transactions: Transaction[]): Array<{ key: string; date: Date; items: Transaction[]; spent: number }> {
  const groups = new Map<string, Transaction[]>();
  for (const tx of [...transactions].sort((a, b) => b.date.localeCompare(a.date))) {
    const key = dayKey(new Date(tx.date));
    groups.set(key, [...(groups.get(key) ?? []), tx]);
  }
  return [...groups].map(([key, items]) => ({
    key,
    date: fromDayKey(key),
    items,
    spent: sum(items.filter((tx) => tx.type === 'expense').map((tx) => tx.amount)),
  }));
}

export const monthsFromNow = (now: Date, months: number): string => dayKey(new Date(now.getTime() + months * 30.44 * DAY));
