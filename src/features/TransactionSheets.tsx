import { CalendarClock, ChevronDown, Delete, ScanText, Search, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { CATEGORY_ICONS, Tile, categoryColor } from '../components/icons';
import { Sheet, useSheet } from '../components/Sheet';
import { TransactionRow, titleOf } from '../components/TransactionRow';
import { Segmented, TextInput, useMoney } from '../components/ui';
import { addTransactions, deleteTransaction, updateTransaction } from '../lib/actions';
import { CATEGORIES, categorize, categoryOf } from '../lib/categories';
import { currencyOf, symbolPrefix } from '../lib/currency';
import { dayKey, longDay, relativeDay } from '../lib/dates';
import { expensesIn, groupByDay, rangeFor, sum } from '../lib/finance';
import { haptic } from '../lib/platform';
import { undoable, useAppState } from '../lib/store';
import type { CategoryId, Timeframe, Transaction, TxType } from '../lib/types';
import { useUi, type TxDraft } from '../ui';

const TYPES = [
  { value: 'expense', label: 'Expense' },
  { value: 'income', label: 'Income' },
] as const;
const INCOME_LABELS = ['Allowance', 'Salary', 'Freelance', 'Side hustle', 'Refund', 'Gift'];

const toLocalInput = (date: Date): string => `${dayKey(date)}T${date.toTimeString().slice(0, 5)}`;
const group = (text: string): string => text.replace(/^\d+/, (whole) => whole.replace(/\B(?=(\d{3})+(?!\d))/g, ','));

/** Amount, then tap a category: logged. Everything else is optional. */
export function TransactionSheet({ tx, draft }: { tx?: Transaction; draft?: TxDraft }) {
  const { prefs, accounts, merchantRules } = useAppState();
  const ui = useUi();
  const money = useMoney();
  const { close, front } = useSheet();
  const start = tx ?? draft;
  const { decimals } = currencyOf(prefs.currency);
  const [type, setType] = useState<TxType>(start?.type ?? 'expense');
  const [text, setText] = useState(start?.amount ? String(start.amount) : '');
  const [merchant, setMerchant] = useState(start?.merchant ?? '');
  const [category, setCategory] = useState<CategoryId | null>(tx?.category ?? null);
  const [date, setDate] = useState<Date | null>(start?.date ? new Date(start.date) : null);
  const [accountId, setAccountId] = useState(tx ? (tx.accountId ?? '') : (draft?.accountId ?? prefs.defaultAccountId));
  const [shake, setShake] = useState(0);
  const amount = Number(text || 0);
  const suggested = merchant.trim() ? categorize(merchant, merchantRules) : (draft?.category ?? null);

  const press = (key: string): void => {
    haptic();
    setText((current) => {
      if (key === 'back') return current.slice(0, -1);
      if (key === '.') return !decimals || current.includes('.') ? current : `${current || '0'}.`;
      const next = current === '0' ? key : current + key;
      const [whole = '', fraction = ''] = next.split('.');
      return whole.length > 9 || fraction.length > decimals ? current : next;
    });
  };
  useEffect(() => {
    if (!front) return;
    const onKey = (event: KeyboardEvent): void => {
      if (event.metaKey || event.ctrlKey || (event.target instanceof Element && event.target.closest('input, select, textarea'))) return;
      const key = event.key === 'Backspace' ? 'back' : event.key === ',' ? '.' : event.key;
      if (key === 'back' || /^[\d.]$/.test(key)) press(key);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const save = (chosen: { category?: CategoryId; merchant?: string } = {}): void => {
    if (!(amount > 0)) {
      setShake((count) => count + 1);
      return;
    }
    const name = (chosen.merchant ?? merchant).trim();
    const entry = {
      type, amount, merchant: name, category: chosen.category ?? category ?? suggested ?? 'other',
      date: (date ?? new Date()).toISOString(), accountId: accountId || undefined,
    };
    const undo = undoable(() => {
      if (tx) updateTransaction(tx.id, entry);
      else addTransactions([{ ...entry, source: draft?.source ?? 'manual', fingerprint: draft?.fingerprint, note: draft?.note }], { teach: true });
    });
    close();
    const label = name || (type === 'income' ? 'Income' : categoryOf(entry.category).label);
    ui.notify(tx ? `${label} updated` : `${label}, ${money(amount)} logged`, { undo });
  };

  return (
    <Sheet
      title={tx ? 'Edit transaction' : 'New transaction'}
      leading={tx && (
        <button type="button" className="press grid size-10 place-items-center rounded-full bg-fill text-bad-ink" aria-label="Delete transaction"
          onClick={() => {
            const undo = undoable(() => deleteTransaction(tx.id));
            close();
            ui.notify(`${titleOf(tx)} deleted`, { undo });
          }}>
          <Trash2 size={18} />
        </button>
      )}
      footer={tx && <button type="button" className="press btn btn-primary w-full" disabled={!(amount > 0)} onClick={() => save()}>Save changes</button>}
    >
      <Segmented label="Type" options={TYPES} value={type} onChange={setType} />

      {draft?.hint && <p className="mt-3 rounded-[16px] bg-warn/15 px-3.5 py-2.5 text-[14px]">{draft.hint}</p>}
      <div key={shake} className={`num my-3 flex min-h-[64px] items-center short:my-2 short:min-h-[48px] short:leading-none justify-center font-semibold tracking-[-0.035em] ${shake ? 'shake' : ''}`}
        style={{ fontSize: text.length > 9 ? 40 : 54 }} aria-live="polite" aria-label={`Amount ${amount}`}>
        <span className="me-0.5 text-[0.58em] font-medium text-ink-2">{symbolPrefix(prefs.currency)}</span>
        <span className={text ? '' : 'text-ink-3'}>{group(text) || '0'}</span>
      </div>

      <div className="mb-3 grid grid-cols-[1fr_auto_auto] gap-2 short:mb-2">
        <TextInput aria-label={type === 'income' ? 'From' : 'Merchant'} placeholder={type === 'income' ? 'From (optional)' : 'Where (optional)'} maxLength={80}
          className="!min-h-[44px] !rounded-[16px] !px-3.5 !text-[16px]" value={merchant} onChange={(event) => setMerchant(event.target.value)} />
        <label className="relative flex min-h-[44px] items-center gap-1.5 rounded-[16px] bg-fill px-3 text-[14px] font-medium">
          <CalendarClock size={16} className="text-ink-2" aria-hidden />
          <span className="num">{date ? relativeDay(date, new Date()) : 'Now'}</span>
          <input type="datetime-local" aria-label="Date and time" className="absolute inset-0 w-full opacity-0" value={toLocalInput(date ?? new Date())} max={toLocalInput(new Date())}
            onClick={(event) => { try { event.currentTarget.showPicker(); } catch { /* opens natively */ } }}
            onChange={(event) => setDate(event.target.value ? new Date(event.target.value) : null)} />
        </label>
        <label className="relative flex min-h-[44px] max-w-[116px] items-center gap-1 rounded-[16px] bg-fill px-3 text-[14px] font-medium">
          <span className="truncate">{accounts.find((account) => account.id === accountId)?.name ?? 'No account'}</span>
          <ChevronDown size={14} className="shrink-0 text-ink-3" aria-hidden />
          <select aria-label="Account" className="absolute inset-0 w-full opacity-0" value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {(!accountId || !accounts.some((account) => account.id === accountId)) && <option value={accountId}>No account</option>}
            {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
          </select>
        </label>
      </div>

      {type === 'expense' ? (
        <div role="group" aria-label={tx ? 'Category' : 'Tap a category to log'} className="grid grid-cols-5 gap-x-1 gap-y-1.5 short:gap-y-0">
          {CATEGORIES.map(({ id, short, label }) => {
            const marked = tx ? category === id : suggested === id;
            return (
              <button key={id} type="button" aria-label={tx ? label : `Log to ${label}`} aria-pressed={tx ? marked : undefined}
                className={`press flex flex-col items-center gap-1 rounded-[20px] border py-2 short:py-1 ${marked ? 'border-accent-ink bg-accent-soft' : 'border-transparent'}`}
                onClick={() => (tx ? (haptic(), setCategory(id)) : save({ category: id }))}>
                <Tile icon={CATEGORY_ICONS[id]} color={categoryColor(id)} size={42} />
                <span className="text-[12px] font-medium">{short}</span>
              </button>
            );
          })}
          {!tx && !draft && (
            <button type="button" className="press flex flex-col items-center gap-1 rounded-[20px] border border-transparent py-2 short:py-1" onClick={() => { close(); ui.open({ type: 'autotrack' }); }}>
              <span className="grid size-[42px] place-items-center rounded-[14px] border border-dashed border-ink-3 text-ink-2"><ScanText size={20} strokeWidth={1.8} aria-hidden /></span>
              <span className="text-[12px] font-medium">Paste alert</span>
            </button>
          )}
        </div>
      ) : !tx ? (
        <div role="group" aria-label="Tap a source to log" className="grid grid-cols-3 gap-2">
          {INCOME_LABELS.map((label) => (
            <button key={label} type="button" className="press min-h-[48px] rounded-[18px] bg-fill text-[15px] font-medium" onClick={() => save({ merchant: merchant.trim() || label })}>{label}</button>
          ))}
        </div>
      ) : null}
      {!tx && <p className="mt-2.5 text-center text-[13px] text-ink-2 short:mt-1">{amount > 0 ? `Tap a ${type === 'income' ? 'source' : 'category'} to log it` : 'Enter an amount first'}</p>}

      <div className="mt-3 grid grid-cols-3 gap-1.5 short:mt-1.5" role="group" aria-label="Keypad">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back'].map((key) => (
          <button key={key} type="button" aria-label={key === 'back' ? 'Delete digit' : key === '.' ? 'Decimal point' : key} disabled={key === '.' && !decimals}
            className="press num grid h-[50px] place-items-center short:h-[44px] rounded-[18px] bg-fill text-[23px] font-medium disabled:opacity-0" onClick={() => press(key)}>
            {key === 'back' ? <Delete size={22} strokeWidth={1.8} /> : key}
          </button>
        ))}
      </div>
    </Sheet>
  );
}

const FRAME_LABEL: Record<Timeframe, string> = { today: 'today', week: 'this week', month: 'this month', year: 'this year' };
const PAGE = 60;

export function TransactionsSheet({ category, timeframe, now }: { category?: CategoryId; timeframe?: Timeframe; now: Date }) {
  const { transactions } = useAppState();
  const money = useMoney();
  const [query, setQuery] = useState('');
  const [limit, setLimit] = useState(PAGE);
  const end = useRef<HTMLDivElement>(null);
  const matches = useMemo(() => {
    const scoped = timeframe ? expensesIn(transactions, rangeFor(timeframe, now)) : transactions;
    const wanted = query.trim().toLowerCase();
    return scoped.filter((tx) =>
      (!category || (tx.type === 'expense' && tx.category === category)) &&
      (!wanted || `${titleOf(tx)} ${tx.type === 'income' ? 'income' : categoryOf(tx.category).label} ${tx.note ?? ''} ${tx.amount}`.toLowerCase().includes(wanted)));
  }, [transactions, category, timeframe, query, now]);
  const groups = groupByDay(matches);
  const total = sum(matches.map((tx) => (tx.type === 'expense' ? tx.amount : 0)));

  // Long histories load as you scroll.
  useEffect(() => {
    if (!end.current) return;
    const observer = new IntersectionObserver(([entry]) => entry?.isIntersecting && setLimit((count) => count + PAGE), { rootMargin: '400px' });
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [limit, matches.length]);

  let shown = 0;
  return (
    <Sheet title={category ? categoryOf(category).label : 'All activity'}>
      <label className="field mb-3 flex items-center gap-2.5">
        <Search size={18} className="shrink-0 text-ink-3" aria-hidden />
        <input type="search" aria-label="Search transactions" placeholder="Search" className="w-full bg-transparent outline-none" autoComplete="off" value={query}
          onChange={(event) => { setQuery(event.target.value); setLimit(PAGE); }} />
      </label>
      <p className="num mb-1 px-1 text-[14px] text-ink-2">
        {money(total)} spent{timeframe ? ` ${FRAME_LABEL[timeframe]}` : ''} in {matches.filter((tx) => tx.type === 'expense').length} purchases
      </p>
      {groups.map((day) => {
        if (shown >= limit) return null;
        shown += day.items.length;
        return (
          <section key={day.key} className="mt-4">
            <h3 className="num mb-0.5 flex justify-between px-1 text-[13px] font-medium text-ink-2">
              <span>{['Today', 'Yesterday'].includes(relativeDay(day.date, now)) ? relativeDay(day.date, now) : longDay(day.date)}</span>
              {day.spent > 0 && <span>{money(day.spent)}</span>}
            </h3>
            <ul className="rows">{day.items.map((tx) => <TransactionRow key={tx.id} tx={tx} now={now} showDay={false} />)}</ul>
          </section>
        );
      })}
      {shown < matches.length && <div ref={end} className="h-10" />}
      {matches.length === 0 && <p className="py-10 text-center text-[15px] text-ink-2">{query ? `Nothing matches “${query.trim()}”.` : 'Nothing here yet.'}</p>}
    </Sheet>
  );
}
