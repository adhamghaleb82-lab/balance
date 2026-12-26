import { ArrowDownRight, ArrowUpRight, ChevronRight, ReceiptText, Sparkles } from 'lucide-react';
import { ForecastChart, SpendingColumns } from '../components/charts';
import { CategoryTile, categoryColor } from '../components/icons';
import { TransactionRow } from '../components/TransactionRow';
import { Bar, BigMoney, Card, Empty, Segmented, TextButton, healthColor, useMoney } from '../components/ui';
import { categoryOf } from '../lib/categories';
import { formatCompact } from '../lib/currency';
import { daysBetween, monthName } from '../lib/dates';
import {
  bucketsFor, budgetStatus, expensesIn, forecastAt, forecastInput, previousRange, rangeFor, sum, totalsByCategory,
} from '../lib/finance';
import { useAppState } from '../lib/store';
import type { Timeframe } from '../lib/types';
import { useUi } from '../ui';

const FRAMES = [
  { value: 'today', label: 'Today' },
  { value: 'week', label: 'This Week' },
  { value: 'month', label: 'This Month' },
  { value: 'year', label: 'This Year' },
] as const;
const PREVIOUS: Record<Timeframe, string> = { today: 'yesterday', week: 'last week', month: 'last month', year: 'last year' };

export function Home({ now, frame, setFrame }: { now: Date; frame: Timeframe; setFrame: (frame: Timeframe) => void }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const range = rangeFor(frame, now);
  const expenses = expensesIn(state.transactions, range);
  const spent = sum(expenses.map((tx) => tx.amount));
  const before = sum(expensesIn(state.transactions, previousRange(frame, now)).map((tx) => tx.amount));
  const change = before > 0 ? (spent - before) / before : null;
  const totals = totalsByCategory(expenses);
  const largest = totals[0]?.amount ?? 1;
  const budget = budgetStatus(state, now);
  const input = forecastInput(state);
  const future = forecastAt(input, input.years * 12).total;
  const recent = [...state.transactions].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 6);
  const daysSoFar = daysBetween(range.start, now) + 1;
  const caption = frame === 'today' ? 'Touch a column to see each part of the day' : `${money(spent / daysSoFar, { decimals: 'none' })} a day on average`;

  return (
    <div className="rise space-y-3.5">
      <Segmented glass label="Timeframe" options={FRAMES} value={frame} onChange={setFrame} />

      <Card label="Total spent">
        <div className="flex items-start justify-between gap-3">
          <p className="label">Total spent</p>
          {change !== null && Math.abs(change) >= 0.005 && (
            <span className={`num -my-1 flex items-center gap-1 rounded-full px-2.5 py-1 text-[13px] font-semibold ${change > 0 ? 'bg-bad/12 text-bad-ink' : 'bg-good/14 text-good-ink'}`}>
              {change > 0 ? <ArrowUpRight size={14} aria-hidden /> : <ArrowDownRight size={14} aria-hidden />}
              {Math.min(999, Math.round(Math.abs(change) * 100))}% {change > 0 ? 'more' : 'less'} than {PREVIOUS[frame]}
            </span>
          )}
        </div>
        <div className="mt-1.5 mb-3"><BigMoney value={spent} max={56} from={0} /></div>
        <SpendingColumns key={frame} buckets={bucketsFor(frame, expenses, now)} caption={caption} />
      </Card>

      <Card title={`${monthName(now)} budget`} action={<TextButton onClick={() => ui.setTab('budget')}>Budget<ChevronRight size={16} aria-hidden /></TextButton>}>
        <div className="num mb-3 flex items-end justify-between gap-3">
          <div>
            <p className={`text-[24px] font-semibold tracking-[-0.02em] ${budget.remaining < 0 ? 'text-bad-ink' : ''}`}>{money(Math.abs(budget.remaining), { decimals: 'none' })}</p>
            <p className="text-[13px] text-ink-2">{budget.remaining < 0 ? 'over budget' : 'left to spend'}</p>
          </div>
          <div className="text-end">
            <p className="text-[15px] font-medium">{money(budget.spent, { decimals: 'none' })}</p>
            <p className="text-[13px] text-ink-2">of {money(budget.budget, { decimals: 'none' })}</p>
          </div>
        </div>
        <Bar ratio={budget.ratio} color={healthColor(budget.ratio)} label="Monthly budget used" marker={budget.elapsed} height={10} />
        <p className="mt-3 text-[13px] text-ink-2">{paceLine(budget.ratio, budget.elapsed)}</p>
      </Card>

      <Card title="Where did the money go?">
        {totals.length ? (
          <>
            <div className="mb-3 flex h-3 gap-[2px]" aria-hidden>
              {[...totals].sort((a, b) => order(a.category) - order(b.category)).map(({ category, share }) => (
                <span key={category} className="min-w-[3px] rounded-[4px] transition-[flex-grow] duration-700" style={{ flexGrow: share, background: categoryColor(category) }} />
              ))}
            </div>
            <ul>
              {totals.map(({ category, amount, share, count }) => (
                <li key={category}>
                  <button type="button" className="press press-soft flex min-h-[60px] w-full items-center gap-3 text-start"
                    onClick={() => ui.open({ type: 'transactions', category, timeframe: frame })}>
                    <CategoryTile category={category} size={38} />
                    <span className="min-w-0 flex-1">
                      <span className="mb-1.5 flex items-baseline justify-between gap-3">
                        <span className="truncate text-[15px] font-medium">{categoryOf(category).label}</span>
                        <span className="num shrink-0 text-[15px] font-semibold">{money(amount, { decimals: 'none' })}</span>
                      </span>
                      <span className="flex items-center gap-2.5">
                        <span className="h-1.5 flex-1">
                          <span className="bar-fill block h-1.5 !rounded-full" style={{ width: `${Math.max(2, (amount / largest) * 100)}%`, background: categoryColor(category) }} />
                        </span>
                        <span className="num w-9 text-end text-[12px] text-ink-2">{share < 0.01 ? '<1' : Math.round(share * 100)}%</span>
                        <span className="sr-only">{count} transactions</span>
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="py-4 text-[15px] text-ink-2">Nothing spent {frame === 'today' ? 'today' : `this ${frame}`} yet.</p>
        )}
      </Card>

      <button type="button" className="glass card press press-soft block w-full text-start" onClick={() => ui.setTab('forecast')}>
        <span className="flex items-center justify-between gap-3">
          <span className="text-[17px] font-semibold">Future net worth</span>
          <ChevronRight size={18} className="text-ink-3" aria-hidden />
        </span>
        <span className="mt-2 flex items-end justify-between gap-4">
          <span className="num min-w-0">
            <span className="block text-[26px] font-semibold tracking-[-0.025em]">{formatCompact(future, state.prefs.currency)}</span>
            <span className="block text-[13px] text-ink-2">in {input.years} {input.years === 1 ? 'year' : 'years'}, saving {money(input.monthly, { decimals: 'none' })} a month</span>
          </span>
          <span className="w-[104px] shrink-0"><ForecastChart mini input={input} height={52} startYear={now.getFullYear()} /></span>
        </span>
      </button>

      <Card title="Recent activity" action={recent.length > 0 && <TextButton onClick={() => ui.open({ type: 'transactions' })}>See all<ChevronRight size={16} aria-hidden /></TextButton>}>
        {recent.length ? (
          <ul className="rows -mb-2">{recent.map((tx) => <TransactionRow key={tx.id} tx={tx} now={now} />)}</ul>
        ) : (
          <Empty icon={ReceiptText} title="No transactions yet"
            action={<button type="button" className="press btn btn-quiet btn-small" onClick={() => ui.open({ type: 'autotrack' })}><Sparkles size={17} aria-hidden />Paste a bank alert</button>}>
            Tap + to log your first one, or paste an alert and let Balance read it.
          </Empty>
        )}
      </Card>
    </div>
  );
}

const ORDER = ['transport', 'food', 'groceries', 'bills', 'shopping', 'health', 'entertainment', 'subscriptions', 'other'];
const order = (id: string): number => ORDER.indexOf(id);

function paceLine(ratio: number, elapsed: number): string {
  if (ratio > 1) return 'You have gone past this month’s budget.';
  const gap = ratio - elapsed;
  if (gap > 0.08) return 'Spending faster than the month is passing. The line marks today.';
  if (gap < -0.08) return 'Well inside your budget. The line marks today.';
  return 'Right on pace. The line marks today.';
}
