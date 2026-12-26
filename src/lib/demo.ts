import { round } from './currency';
import { daysInMonth, monthKey } from './dates';
import { monthsFromNow } from './finance';
import { uid } from './state';
import type { AppState, Bill, CategoryId, Goal, Transaction } from './types';

/** Same seed, same sample data. */
function random(seed: number): () => number {
  let value = seed;
  return () => {
    value = (value + 0x6d2b79f5) | 0;
    let mixed = Math.imul(value ^ (value >>> 15), 1 | value);
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed;
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  };
}

/** Purchases per month and where they happen. Bills and subscriptions come from the sample bills. */
const HABITS: ReadonlyArray<{ category: CategoryId; count: number; hours: [number, number]; places: string[] }> = [
  { category: 'food', count: 15, hours: [12, 23], places: ['Talabat', "McDonald's", 'Starbucks', 'Buffalo Burger', 'Cilantro', 'Pizza Hut'] },
  { category: 'transport', count: 16, hours: [7, 22], places: ['Uber', 'Metro', 'Careem', 'InDrive', 'Shell'] },
  { category: 'groceries', count: 5, hours: [10, 21], places: ['Carrefour', 'Breadfast', 'Spinneys'] },
  { category: 'shopping', count: 3, hours: [12, 22], places: ['Amazon', 'Noon', 'Zara', 'H&M'] },
  { category: 'entertainment', count: 4, hours: [16, 23], places: ['Steam', 'VOX Cinemas', 'PlayStation Store'] },
  { category: 'health', count: 1, hours: [11, 20], places: ['El Ezaby Pharmacy'] },
  { category: 'other', count: 4, hours: [10, 21], places: ['Stationery', 'Barber', 'Gift', 'Laundry'] },
];

const BILLS: ReadonlyArray<{ name: string; category: CategoryId; share: number; dueDay: number }> = [
  { name: 'Mobile plan', category: 'bills', share: 0.3, dueDay: 3 },
  { name: 'Home internet', category: 'bills', share: 0.45, dueDay: 12 },
  { name: 'Netflix', category: 'subscriptions', share: 0.45, dueDay: 8 },
  { name: 'Spotify', category: 'subscriptions', share: 0.25, dueDay: 21 },
  { name: 'Gym', category: 'health', share: 0.55, dueDay: 28 },
];

const MONTHS = 6;

/**
 * Six months of believable history, scaled to the user's own budget. Sample
 * transactions carry no accountId, so real balances are never touched.
 */
export function buildDemo(state: AppState, now: Date): Pick<AppState, 'transactions' | 'bills' | 'goals'> {
  const next = random(20_270);
  const between = (min: number, max: number): number => min + next() * (max - min);
  const pick = <T,>(items: readonly T[]): T => items[Math.floor(next() ** 1.4 * items.length)]!;
  const budget = state.budget || 10_000;
  const tidy = (value: number): number => {
    const step = budget >= 5000 ? 5 : budget >= 500 ? 0.5 : 0.05;
    return round(Math.max(step, Math.round(value / step) * step));
  };
  const limit = (id: CategoryId): number => state.limits[id] || budget * 0.08;
  const transactions: Transaction[] = [];
  const push = (tx: Omit<Transaction, 'id' | 'source' | 'demo'>): string => {
    const id = uid();
    transactions.push({ ...tx, id, source: 'demo', demo: true });
    return id;
  };

  const bills: Bill[] = BILLS.map((bill) => ({
    id: uid(), name: bill.name, category: bill.category, dueDay: bill.dueDay, amount: tidy(limit(bill.category) * bill.share), paid: {}, demo: true,
  }));

  for (let offset = MONTHS - 1; offset >= 0; offset--) {
    const month = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const days = daysInMonth(month);
    const mood = between(0.78, 1.04);

    const payday = new Date(month.getFullYear(), month.getMonth(), 1, 9, 5);
    if (state.profile.monthlyIncome > 0 && payday <= now) {
      push({ type: 'income', amount: state.profile.monthlyIncome, merchant: 'Monthly income', category: 'other', date: payday.toISOString() });
    }

    for (const { category, count, hours, places } of HABITS) {
      const fixed = bills.filter((bill) => bill.category === category).reduce((total, bill) => total + bill.amount, 0);
      const average = (Math.max(limit(category) - fixed, limit(category) * 0.2) * mood) / count;
      for (let i = 0; i < count; i++) {
        // One purchase per slice of the month, so spending is spread out like real life.
        const day = Math.min(days, 1 + Math.floor(((i + next()) / count) * days));
        const date = new Date(month.getFullYear(), month.getMonth(), day, Math.floor(between(...hours)), Math.floor(between(0, 60)));
        const amount = tidy(average * between(0.55, 1.45));
        if (date <= now) push({ type: 'expense', amount, merchant: pick(places), category, date: date.toISOString() });
      }
    }

    for (const bill of bills) {
      const date = new Date(month.getFullYear(), month.getMonth(), Math.min(bill.dueDay, days), 10, 15);
      if (date > now) continue;
      const key = monthKey(date);
      bill.paid[key] = push({
        type: 'expense', amount: bill.amount, merchant: bill.name, category: bill.category, date: date.toISOString(), billId: bill.id, billMonth: key,
      });
    }
  }

  const goals: Goal[] = [
    { id: uid(), name: 'New GPU', icon: 'cpu', target: tidy(budget * 1.8), saved: tidy(budget * 1.15), targetDate: monthsFromNow(now, 4), demo: true },
    { id: uid(), name: 'Summer trip', icon: 'plane', target: tidy(budget * 2.4), saved: tidy(budget * 0.7), targetDate: monthsFromNow(now, 7), demo: true },
  ];
  return { transactions, bills, goals };
}
