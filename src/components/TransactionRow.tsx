import { categoryOf } from '../lib/categories';
import { deleteTransaction } from '../lib/actions';
import { relativeDay, timeOf } from '../lib/dates';
import { undoable } from '../lib/store';
import type { Transaction } from '../lib/types';
import { useUi } from '../ui';
import { CategoryTile } from './icons';
import { SwipeRow } from './SwipeRow';
import { useMoney } from './ui';

export const titleOf = (tx: Transaction): string => tx.merchant || (tx.type === 'income' ? 'Income' : categoryOf(tx.category).label);

export function TransactionRow({ tx, now, showDay = true }: { tx: Transaction; now: Date; showDay?: boolean }) {
  const ui = useUi();
  const money = useMoney();
  const date = new Date(tx.date);
  const kind = tx.type === 'income' ? 'Income' : categoryOf(tx.category).short;
  return (
    <SwipeRow
      label={titleOf(tx)}
      onEdit={() => ui.open({ type: 'transaction', tx })}
      onDelete={() => {
        const undo = undoable(() => deleteTransaction(tx.id));
        ui.notify(`${titleOf(tx)} deleted`, { undo });
      }}
    >
      <CategoryTile category={tx.category} type={tx.type} />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[16px] font-medium">{titleOf(tx)}</span>
        <span className="num block truncate text-[13px] text-ink-2">
          {kind} · {showDay ? `${relativeDay(date, now)}, ` : ''}{timeOf(date)}
        </span>
      </span>
      <span className={`num shrink-0 text-[16px] font-semibold ${tx.type === 'income' ? 'text-good-ink' : ''}`}>
        {money(tx.type === 'income' ? tx.amount : -tx.amount, { sign: tx.type === 'income' })}
      </span>
    </SwipeRow>
  );
}
