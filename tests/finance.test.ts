import { beforeEach, describe, expect, it } from 'vitest';
import {
  addTransactions, applyPlan, clearDemo, contribute, deleteBill, deleteGoal, deleteTransaction, hasDemo, loadDemo, resetAll, saveBill,
  saveGoal, setBillPaid, setBudget, updateTransaction, type PlanDraft,
} from '../src/lib/actions';
import { fromBackup, toBackup, toCsv } from '../src/lib/backup';
import { formatCompact, formatMoney } from '../src/lib/currency';
import {
  allocate, billStatus, bucketsFor, budgetStatus, expensesIn, forecastAt, forecastSeries, goalPace, netWorth, niceTicks,
  previousRange, rangeFor, totalsByCategory,
} from '../src/lib/finance';
import { DEFAULT_QUIZ, insightsFor, limitsFrom } from '../src/lib/plan';
import { guessCurrency, readState } from '../src/lib/state';
import { getState, undoable } from '../src/lib/store';

const now = new Date(2026, 11, 26, 18, 0);
const draft: PlanDraft = {
  currency: 'EGP', incomeSource: 'salary', income: 20_000, balances: { card: 12_000, cash: 500 }, quiz: { ...DEFAULT_QUIZ, top: ['food'] },
  save: 3000, emergency: 1000, budget: 14_000, limits: limitsFrom(14_000, { ...DEFAULT_QUIZ, top: ['food'] }),
};
const balance = (id = 'card') => getState().accounts.find((account) => account.id === id)!.balance;
const total = (values: number[]) => Math.round(values.reduce((a, b) => a + b, 0) * 1000) / 1000;
const expense = (amount: number, merchant = 'Uber') => ({
  type: 'expense' as const, amount, merchant, category: 'transport' as const, date: now.toISOString(), source: 'manual' as const, accountId: 'card',
});

beforeEach(() => {
  resetAll();
  applyPlan(draft, 'reset', now);
});

describe('money moves', () => {
  it('spending, editing and deleting keep the balance exact', () => {
    const [tx] = addTransactions([expense(150.1)]);
    expect(balance()).toBe(11_849.9);
    updateTransaction(tx!.id, { amount: 200, accountId: 'cash' });
    expect([balance(), balance('cash')]).toEqual([12_000, 300]);
    updateTransaction(tx!.id, { type: 'income' });
    expect(balance('cash')).toBe(700);
    deleteTransaction(tx!.id);
    expect([balance(), balance('cash')]).toEqual([12_000, 500]);
  });

  it('undo restores everything, but never erases newer changes', () => {
    const [tx] = addTransactions([expense(100)]);
    const undo = undoable(() => deleteTransaction(tx!.id));
    expect(undo()).toBe(true);
    expect(balance()).toBe(11_900);
    const stale = undoable(() => deleteTransaction(tx!.id));
    addTransactions([expense(5)]);
    expect(stale()).toBe(false);
    expect(getState().transactions).toHaveLength(1);
  });

  it('remembers category corrections', () => {
    const [tx] = addTransactions([expense(50, 'Corner Place')]);
    updateTransaction(tx!.id, { category: 'food' });
    expect(getState().merchantRules['corner place']).toBe('food');
  });
});

describe('bills', () => {
  const add = () => {
    saveBill({ name: 'Netflix', amount: 200, dueDay: 31, category: 'subscriptions' });
    return getState().bills[0]!;
  };
  it('paying logs spending; un-paying removes it', () => {
    const bill = add();
    expect(budgetStatus(getState(), now)).toMatchObject({ spent: 0, reserved: 200 });
    expect(setBillPaid(bill.id, true, now)).toBe('logged');
    expect(budgetStatus(getState(), now)).toMatchObject({ spent: 200, reserved: 0 });
    expect(balance()).toBe(11_800);
    expect(setBillPaid(bill.id, false, now)).toBe('unpaid');
    expect(getState().transactions).toHaveLength(0);
    expect(balance()).toBe(12_000);
  });
  it('links a payment that was already tracked instead of counting it twice', () => {
    const bill = add();
    const [tx] = addTransactions([{ ...expense(200, 'Netflix'), source: 'alert' }]);
    expect(setBillPaid(bill.id, true, now)).toBe('linked');
    expect(balance()).toBe(11_800);
    setBillPaid(bill.id, false, now);
    expect(getState().transactions.map((item) => item.id)).toEqual([tx!.id]);
  });
  it('deleting the payment marks the bill unpaid; deleting the bill keeps history', () => {
    const bill = add();
    setBillPaid(bill.id, true, now);
    deleteTransaction(getState().transactions[0]!.id);
    expect(billStatus(getState().bills[0]!, now).tone).toBe('later');
    setBillPaid(bill.id, true, now);
    deleteBill(bill.id);
    expect(getState().transactions).toHaveLength(1);
  });
  it('clamps day 31 and starts fresh each month', () => {
    const bill = add();
    setBillPaid(bill.id, true, now);
    expect(billStatus(getState().bills[0]!, new Date(2027, 1, 27)).label).toBe('Due tomorrow');
    expect(billStatus(getState().bills[0]!, now).label).toBe('Paid');
  });
});

describe('goals and net worth', () => {
  it('contributing moves money without changing net worth', () => {
    saveGoal({ name: 'Trip', icon: 'plane', target: 5000, saved: 0, targetDate: '2027-06-26' });
    const goal = getState().goals.find((item) => item.name === 'Trip')!;
    const before = netWorth(getState()).total;
    contribute(goal.id, 2000, 'card');
    expect(netWorth(getState()).total).toBe(before);
    expect(balance()).toBe(10_000);
    const pace = goalPace(getState().goals.find((item) => item.id === goal.id)!, now);
    expect(pace.progress).toBe(0.4);
    expect(pace.perMonth).toBeGreaterThan(490);
    deleteGoal(goal.id);
    expect(balance()).toBe(12_000);
  });
  it('the plan creates one emergency goal, and retaking the test does not add another', () => {
    applyPlan({ ...draft, budget: 10_000 }, 'keep', now);
    expect(getState().goals.filter((goal) => goal.icon === 'shield').map((goal) => goal.target)).toEqual([30_000]);
  });
});

describe('budget', () => {
  it('safe to spend leaves room for unpaid bills', () => {
    addTransactions([expense(2000)]);
    saveBill({ name: 'Rent', amount: 6000, dueDay: 28, category: 'bills' });
    expect(budgetStatus(getState(), now)).toMatchObject({ spent: 2000, remaining: 12_000, reserved: 6000, daysLeft: 6, safePerDay: 1000 });
  });
  it('category limits always add up to the budget', () => {
    for (const amount of [0, 37.5, 999, 14_000, 123_457.89]) {
      expect(total(Object.values(limitsFrom(amount, DEFAULT_QUIZ)))).toBe(amount);
      expect(Math.min(...Object.values(limitsFrom(amount, DEFAULT_QUIZ)))).toBeGreaterThanOrEqual(0);
    }
    setBudget(21_000, true);
    expect(total(Object.values(getState().limits))).toBe(21_000);
    expect(total(Object.values(allocate(100, getState().limits)))).toBe(100);
  });
  it('quiz answers change the plan', () => {
    const foodie = limitsFrom(10_000, { top: ['food'], eatingOut: 3, commute: 'walk', subscriptions: 0, spare: 'social' });
    const gamer = limitsFrom(10_000, { top: ['entertainment'], eatingOut: 0, commute: 'walk', subscriptions: 3, spare: 'play' });
    expect(foodie.food).toBeGreaterThan(gamer.food * 2);
    expect(gamer.entertainment).toBeGreaterThan(foodie.entertainment * 2);
    expect(insightsFor({ ...draft, budget: 18_000 }).unassigned).toBe(-2000);
  });
});

describe('time ranges', () => {
  it('compares with the same point in the previous period', () => {
    expect(previousRange('month', new Date(2026, 2, 31, 10)).end.getDate()).toBe(28);
    expect(previousRange('year', now).end.getFullYear()).toBe(2025);
    const week = rangeFor('week', now);
    expect((week.end.getTime() - week.start.getTime()) / 3_600_000).toBeCloseTo(168, -1);
  });
  it('charts add up to the total for every timeframe', () => {
    loadDemo(now);
    for (const frame of ['today', 'week', 'month', 'year'] as const) {
      const expenses = expensesIn(getState().transactions, rangeFor(frame, now));
      const spent = total(expenses.map((tx) => tx.amount));
      expect(total(bucketsFor(frame, expenses, now).map((bucket) => bucket.amount))).toBeCloseTo(spent, 2);
      expect(total(totalsByCategory(expenses).map((entry) => entry.amount))).toBeCloseTo(spent, 2);
    }
  });
});

describe('forecast', () => {
  it('matches the compound interest formula', () => {
    expect(forecastAt({ start: 1000, monthly: 0, rate: 12, years: 1 }, 12).total).toBeCloseTo(1126.825, 2);
    expect(forecastAt({ start: 0, monthly: 100, rate: 6, years: 10 }, 120).total).toBeCloseTo(16_387.93, 1);
    expect(forecastAt({ start: 500, monthly: 100, rate: 0, years: 1 }, 12)).toMatchObject({ total: 1700, contributed: 1700 });
  });
  it('covers 1 to 30 years and never drops contributions', () => {
    for (let years = 1; years <= 30; years++) {
      const points = forecastSeries({ start: 1000, monthly: 200, rate: 5, years });
      expect(points[0]!.year).toBe(0);
      expect(points.at(-1)!.year).toBe(years);
      expect(points.every((point) => point.total >= point.contributed - 1e-6)).toBe(true);
    }
    expect(niceTicks(0, 940_000)).toEqual([0, 250_000, 500_000, 750_000, 1_000_000]);
  });
});

describe('sample data and backups', () => {
  it('sample data never touches real balances and leaves no trace', () => {
    addTransactions([expense(10)]);
    const real = getState();
    loadDemo(now);
    loadDemo(now);
    expect(hasDemo(getState())).toBe(true);
    expect(getState().accounts).toEqual(real.accounts);
    expect(getState().transactions.every((tx) => new Date(tx.date) <= now)).toBe(true);
    clearDemo();
    expect(getState().transactions).toEqual(real.transactions);
    expect([getState().bills, getState().goals]).toEqual([real.bills, real.goals]);
  });
  it('paying a sample bill never moves real money', () => {
    loadDemo(now);
    const gym = getState().bills.find((bill) => bill.name === 'Gym')!;
    expect(setBillPaid(gym.id, true, now)).toBe('logged');
    expect(balance()).toBe(12_000);
    clearDemo();
    expect(getState().transactions).toHaveLength(0);
  });
  it('a backup restores exactly', () => {
    loadDemo(now);
    expect(fromBackup(toBackup(getState(), now))).toEqual(getState());
  });
  it('rejects other files and repairs damaged ones', () => {
    expect(() => fromBackup('hello')).toThrow(/not a Balance backup/);
    expect(() => fromBackup('{"a":1}')).toThrow(/not a Balance backup/);
    const repaired = readState({ onboarded: true, budget: 'x', transactions: [{ amount: -5 }, null, { amount: 5, date: '2026-01-01' }], accounts: 7 });
    expect(repaired.transactions).toHaveLength(1);
    expect(repaired.accounts).toHaveLength(3);
  });
  it('CSV quotes text and defuses formulas', () => {
    addTransactions([expense(10, '=HYPERLINK("x"),1')]);
    expect(toCsv(getState())).toContain(`"'=HYPERLINK(""x""),1"`);
  });
});

describe('formatting', () => {
  it('guesses the currency from the time zone, then the language', () => {
    expect(guessCurrency('en-US', 'Africa/Cairo')).toBe('EGP');
    expect(guessCurrency('de-DE', 'Europe/Berlin')).toBe('EUR');
    expect(guessCurrency('en-US', 'America/New_York')).toBe('USD');
  });
  it('formats money', () => {
    expect(formatMoney(1250, 'EGP')).toBe('E£1,250');
    expect(formatMoney(-1250.5, 'USD')).toBe('\u2212$1,250.50');
    expect(formatMoney(1250, 'AED', { sign: true })).toBe('+AED\u00a01,250');
    expect(formatMoney(1.5, 'KWD')).toBe('KWD\u00a01.500');
    expect(formatMoney(-0.001, 'EGP')).toBe('E£0.00');
    expect([950, 12_500, 1_200_000, 999_600].map((value) => formatCompact(value, 'USD'))).toEqual(['$950', '$12.5K', '$1.2M', '$1M']);
  });
});
