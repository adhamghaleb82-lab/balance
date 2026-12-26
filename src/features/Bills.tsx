import { CalendarCheck2, Check, Plus } from 'lucide-react';
import { CategoryTile } from '../components/icons';
import { SwipeRow } from '../components/SwipeRow';
import { Bar, BigMoney, Card, Empty, TextButton, useMoney } from '../components/ui';
import { deleteBill, setBillPaid } from '../lib/actions';
import { round } from '../lib/currency';
import { monthName, shortDay } from '../lib/dates';
import { billStatus, billTotals, budgetStatus, dueDate, isPaid } from '../lib/finance';
import { haptic } from '../lib/platform';
import { undoable, useAppState } from '../lib/store';
import type { Bill } from '../lib/types';
import { useUi } from '../ui';
import { Stat } from './Budget';

const TONES = { paid: 'text-good-ink', overdue: 'text-bad-ink', soon: 'text-warn-ink', later: 'text-ink-2' };

export function Bills({ now }: { now: Date }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const { total, paid, unpaid } = billTotals(state, now);
  const afterBills = round(state.profile.monthlyIncome - total);
  const bills = [...state.bills].sort((a, b) => Number(isPaid(a, now)) - Number(isPaid(b, now)) || a.dueDay - b.dueDay);
  const paidCount = bills.filter((bill) => isPaid(bill, now)).length;

  const toggle = (bill: Bill): void => {
    haptic();
    const next = !isPaid(bill, now);
    let result: ReturnType<typeof setBillPaid> = null;
    const undo = undoable(() => {
      result = setBillPaid(bill.id, next, now);
    });
    const text = {
      logged: `${bill.name} paid, ${money(bill.amount)} logged`,
      linked: `${bill.name} matched to a payment you already logged`,
      unpaid: `${bill.name} marked unpaid`,
    };
    if (result) ui.notify(text[result], { undo });
  };

  return (
    <div className="rise space-y-3.5">
      <Card label="Bills summary">
        <p className="label">Left after bills</p>
        <div className={`mt-1 mb-4 ${afterBills < 0 ? 'text-bad-ink' : ''}`}><BigMoney value={afterBills} from={0} /></div>
        <dl className="num grid grid-cols-2 gap-2">
          <Stat label="Monthly income" value={money(state.profile.monthlyIncome)} />
          <Stat label="Monthly bills" value={money(total)} />
        </dl>
        {bills.length > 0 && (
          <div className="mt-4">
            <Bar ratio={total ? paid / total : 0} color="var(--good)" label={`${monthName(now)} bills paid`} />
            <p className="num mt-2.5 text-[13px] text-ink-2">
              {unpaid === 0 ? `All ${bills.length} paid for ${monthName(now)}.` : `${paidCount} of ${bills.length} paid. ${money(unpaid)} still to go in ${monthName(now)}.`}
            </p>
          </div>
        )}
      </Card>

      {bills.length ? (
        <Card title={`${monthName(now)} bills`} action={<TextButton onClick={() => ui.open({ type: 'bill' })}><Plus size={17} aria-hidden />Add bill</TextButton>}>
          <div className="rows -mb-2">
            {bills.map((bill) => {
              const status = billStatus(bill, now);
              const done = status.tone === 'paid';
              return (
                <div key={bill.id} className="flex items-center gap-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={done}
                    aria-label={`${bill.name} paid`}
                    className="press -ms-2 grid size-11 shrink-0 place-items-center"
                    onClick={() => toggle(bill)}
                  >
                    <span className={`grid size-7 place-items-center rounded-full border-2 transition-colors duration-300 ${done ? 'border-good bg-good text-(--on-good)' : 'border-ink-3'}`}>
                      <Check size={17} strokeWidth={3} className={`transition-transform duration-500 ease-(--spring) ${done ? 'scale-100' : 'scale-0'}`} aria-hidden />
                    </span>
                  </button>
                  <ul className="min-w-0 flex-1">
                    <SwipeRow
                      label={bill.name}
                      onEdit={() => ui.open({ type: 'bill', bill })}
                      onDelete={() => ui.notify(`${bill.name} deleted`, { undo: undoable(() => deleteBill(bill.id)) })}
                    >
                      <CategoryTile category={bill.category} size={40} />
                      <span className={`min-w-0 flex-1 transition-opacity duration-300 ${done ? 'opacity-70' : ''}`}>
                        <span className="block truncate text-[16px] font-medium">{bill.name}</span>
                        <span className={`num block text-[13px] ${TONES[status.tone]}`}>{status.label}{!done && ` · ${shortDay(dueDate(bill, now))}`}</span>
                      </span>
                      <span className="num shrink-0 text-[16px] font-semibold">{money(bill.amount)}</span>
                    </SwipeRow>
                  </ul>
                </div>
              );
            })}
          </div>
        </Card>
      ) : (
        <Card label="Your bills">
          <Empty
            icon={CalendarCheck2}
            title="No bills yet"
            action={<button type="button" className="press btn btn-primary" onClick={() => ui.open({ type: 'bill' })}><Plus size={19} aria-hidden />Add a bill</button>}
          >
            {budgetStatus(state, now).remaining > 0
              ? `Enjoy 100% of your remaining budget: ${money(budgetStatus(state, now).remaining, { decimals: 'none' })}.`
              : 'Add rent, internet or subscriptions and see what is really left.'}
          </Empty>
        </Card>
      )}
    </div>
  );
}
