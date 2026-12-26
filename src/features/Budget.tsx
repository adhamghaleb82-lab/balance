import { CalendarDays, SlidersHorizontal } from 'lucide-react';
import { CategoryTile } from '../components/icons';
import { Bar, BigMoney, Card, Fit, Row, TextButton, healthColor, useMoney } from '../components/ui';
import { CATEGORIES } from '../lib/categories';
import { round } from '../lib/currency';
import { monthName } from '../lib/dates';
import { budgetStatus, expensesIn, healthOf, rangeFor, sum } from '../lib/finance';
import { useAppState } from '../lib/store';
import { useUi } from '../ui';

export function Budget({ now }: { now: Date }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const status = budgetStatus(state, now);
  const over = status.remaining < 0;
  const expenses = expensesIn(state.transactions, rangeFor('month', now));
  const allocated = sum(Object.values(state.limits));
  const gap = round(state.budget - allocated);
  const rows = CATEGORIES.map((category) => {
    const spent = sum(expenses.filter((tx) => tx.category === category.id).map((tx) => tx.amount));
    const limit = state.limits[category.id];
    return { ...category, spent, limit, ratio: limit > 0 ? spent / limit : spent > 0 ? 1.01 : 0 };
  });

  return (
    <div className="rise space-y-3.5">
      <Card label="Monthly budget summary">
        <div className="flex items-start justify-between">
          <p className="label">{over ? 'Over budget by' : `Left in ${monthName(now)}`}</p>
          <button type="button" className="press btn btn-quiet btn-small -mt-1.5 -me-1.5" onClick={() => ui.open({ type: 'budget' })}>
            <SlidersHorizontal size={16} aria-hidden />Adjust
          </button>
        </div>
        <div className={`mb-4 ${over ? 'text-bad-ink' : ''}`}><BigMoney value={Math.abs(status.remaining)} from={0} /></div>
        <Bar ratio={status.ratio} color={healthColor(status.ratio)} label="Monthly budget used" marker={status.elapsed} height={12} />
        <dl className="num mt-4 grid grid-cols-2 gap-2">
          <Stat label="Total budget" value={money(status.budget)} />
          <Stat label="Spent" value={money(status.spent)} />
        </dl>
      </Card>

      <section className="glass card flex items-center gap-4" aria-label="Safe to spend">
        <span className="grid size-12 shrink-0 place-items-center rounded-[17px] bg-accent-soft text-accent-ink"><CalendarDays size={23} strokeWidth={1.8} aria-hidden /></span>
        <div className="num min-w-0">
          <p className="text-[21px] font-semibold tracking-[-0.02em]">{money(status.safePerDay, { decimals: 'none' })} a day</p>
          <p className="text-[13px] text-ink-2">
            Safe to spend for {status.daysLeft === 1 ? 'today, the last day' : `the next ${status.daysLeft} days`}
            {status.reserved > 0 && `, with ${money(status.reserved, { decimals: 'none' })} kept for unpaid bills`}.
          </p>
        </div>
      </section>

      <Card title="Categories">
        <ul className="rows -mt-1">
          {rows.map(({ id, label, spent, limit, ratio }) => {
            const health = healthOf(ratio);
            const left = round(limit - spent);
            return (
              <li key={id}>
                <button type="button" className="press press-soft block w-full py-3 text-start" onClick={() => ui.open({ type: 'limit', category: id })}>
                  <span className="mb-2.5 flex items-center gap-3">
                    <CategoryTile category={id} size={40} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[16px] font-medium">{label}</span>
                      <span className={`num block text-[13px] ${health === 'over' ? 'text-bad-ink' : health === 'close' ? 'text-warn-ink' : 'text-ink-2'}`}>
                        {limit === 0 && spent === 0 ? 'No limit set' : health === 'over' ? `${money(-left)} over` : `${health === 'close' ? 'Close: ' : ''}${money(left)} left`}
                      </span>
                    </span>
                    <span className="num text-end">
                      <span className="block text-[16px] font-semibold">{money(spent, { decimals: 'none' })}</span>
                      <span className="block text-[13px] text-ink-2">of {money(limit, { decimals: 'none' })}</span>
                    </span>
                  </span>
                  <Bar ratio={ratio} color={healthColor(ratio)} label={`${label} budget used`} />
                </button>
              </li>
            );
          })}
        </ul>
      </Card>

      {gap !== 0 && (
        <Card>
          <Row
            title={gap > 0 ? `${money(gap)} not assigned` : `${money(-gap)} over-assigned`}
            detail={gap > 0 ? 'Part of your budget has no category yet.' : 'Your category limits add up to more than your budget.'}
            value={<TextButton onClick={() => ui.open({ type: 'budget' })}>Fix</TextButton>}
          />
        </Card>
      )}
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-[18px] bg-fill px-3.5 py-3">
      <dt className="text-[13px] text-ink-2">{label}</dt>
      <dd className="mt-0.5 font-semibold"><Fit text={value} max={17} /></dd>
    </div>
  );
}
