import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { ACCOUNT_ICONS, CategoryTile, GOAL_ICONS } from '../components/icons';
import { Sheet, useSheet } from '../components/Sheet';
import { AmountInput, Bar, Chip, Field, Segmented, Select, Slider, TextInput, healthColor, useMoney } from '../components/ui';
import {
  contribute, deleteAccount, deleteBill, deleteGoal, saveAccount, saveBill, saveGoal, setBudget, setLimit, setPrefs,
} from '../lib/actions';
import { CATEGORIES, categoryOf } from '../lib/categories';
import { round } from '../lib/currency';
import { dayKey } from '../lib/dates';
import { expensesIn, goalPace, rangeFor, sum } from '../lib/finance';
import { undoable, useAppState } from '../lib/store';
import type { Account, AccountType, Bill, CategoryId, Goal, GoalIcon } from '../lib/types';
import { useUi } from '../ui';

function DeleteButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" className="press grid size-10 place-items-center rounded-full bg-fill text-bad-ink" aria-label={label} onClick={onClick}>
      <Trash2 size={18} />
    </button>
  );
}

const SaveButton = ({ children, disabled, onClick }: { children: string; disabled?: boolean; onClick: () => void }) => (
  <button type="button" className="press btn btn-primary w-full" disabled={disabled} onClick={onClick}>{children}</button>
);

/* ---------------------------------------------------------------- budget */

export function BudgetSheet() {
  const state = useAppState();
  const money = useMoney();
  const ui = useUi();
  const { close } = useSheet();
  const [budget, setValue] = useState(state.budget);
  const allocated = sum(Object.values(state.limits));
  const mismatch = Math.abs(allocated - budget) > 0.005;
  const [scale, setScale] = useState(true);
  const income = state.profile.monthlyIncome;
  const max = Math.max(income, state.budget * 1.5, 100);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(max)) - 2);
  return (
    <Sheet title="Monthly budget" footer={
      <SaveButton disabled={!(budget > 0)} onClick={() => {
        const undo = undoable(() => setBudget(budget, scale));
        close();
        ui.notify(`Budget set to ${money(budget)}`, { undo });
      }}>Save budget</SaveButton>
    }>
      <AmountInput large aria-label="Monthly budget" value={budget} onChange={setValue} />
      <div className="mt-3"><Slider label="Monthly budget" min={0} max={max} step={step} value={Math.min(max, budget)} describe={money(budget)} onChange={setValue} /></div>
      {income > 0 && <p className="num mt-1 text-[14px] text-ink-2">{Math.round((budget / income) * 100)}% of your {money(income)} income</p>}
      {mismatch && (
        <div className="mt-5">
          <Segmented label="Category limits" options={[{ value: 'scale', label: 'Adjust categories too' }, { value: 'keep', label: 'Keep as they are' }]} value={scale ? 'scale' : 'keep'} onChange={(value) => setScale(value === 'scale')} />
          <p className="mt-2 px-1 text-[13px] text-ink-2">{scale ? 'Every category keeps its share, so the limits add up to the new budget.' : `Your category limits stay at ${money(allocated)} in total.`}</p>
        </div>
      )}
    </Sheet>
  );
}

export function LimitSheet({ category, now }: { category: CategoryId; now: Date }) {
  const state = useAppState();
  const money = useMoney();
  const ui = useUi();
  const { close } = useSheet();
  const [limit, setValue] = useState(state.limits[category]);
  const { label } = categoryOf(category);
  const spent = sum(expensesIn(state.transactions, rangeFor('month', now)).filter((tx) => tx.category === category).map((tx) => tx.amount));
  const others = sum(Object.entries(state.limits).filter(([id]) => id !== category).map(([, value]) => value));
  const free = round(state.budget - others);
  const max = Math.max(state.budget / 2, state.limits[category] * 1.5, spent * 1.2, 100);
  const step = 10 ** Math.max(0, Math.floor(Math.log10(max)) - 2);
  const ratio = limit > 0 ? spent / limit : spent > 0 ? 1.01 : 0;
  return (
    <Sheet title={label} footer={
      <SaveButton onClick={() => {
        const undo = undoable(() => setLimit(category, limit));
        close();
        ui.notify(`${label} limit set to ${money(limit)}`, { undo });
      }}>Save limit</SaveButton>
    }>
      <div className="mb-5 flex items-center gap-3.5">
        <CategoryTile category={category} size={52} />
        <div className="num min-w-0 flex-1">
          <p className="mb-2 text-[15px]"><b className="font-semibold">{money(spent)}</b> <span className="text-ink-2">spent this month</span></p>
          <Bar ratio={ratio} color={healthColor(ratio)} label={`${label} budget used`} />
        </div>
      </div>
      <Field label="Monthly limit"><AmountInput large value={limit} onChange={setValue} /></Field>
      <div className="mt-3"><Slider label={`${label} limit`} min={0} max={max} step={step} value={Math.min(max, limit)} describe={money(limit)} onChange={setValue} /></div>
      <p className="num mt-1 text-[14px] text-ink-2">
        {limit > free ? `${money(round(limit - free))} more than your budget has room for.` : limit < free ? `${money(round(free - limit))} of your budget would still be unassigned.` : 'Your whole budget is assigned.'}
      </p>
      <button type="button" className="press btn btn-quiet btn-small mt-4 w-full" onClick={() => ui.open({ type: 'transactions', category, timeframe: 'month' })}>See this month’s purchases</button>
    </Sheet>
  );
}

/* ----------------------------------------------------------------- bills */

export function BillSheet({ bill }: { bill?: Bill }) {
  const ui = useUi();
  const { close } = useSheet();
  const [name, setName] = useState(bill?.name ?? '');
  const [amount, setAmount] = useState(bill?.amount ?? 0);
  const [dueDay, setDueDay] = useState(bill?.dueDay ?? 1);
  const [category, setCategory] = useState<CategoryId>(bill?.category ?? 'bills');
  return (
    <Sheet
      title={bill ? 'Edit bill' : 'New bill'}
      leading={bill && <DeleteButton label="Delete bill" onClick={() => {
        const undo = undoable(() => deleteBill(bill.id));
        close();
        ui.notify(`${bill.name} deleted`, { undo });
      }} />}
      footer={<SaveButton disabled={!name.trim() || !(amount > 0)} onClick={() => {
        saveBill({ id: bill?.id, name: name.trim(), amount, dueDay, category });
        close();
        ui.notify(bill ? `${name.trim()} updated` : `${name.trim()} added`);
      }}>{bill ? 'Save changes' : 'Add bill'}</SaveButton>}
    >
      <div className="space-y-4">
        <Field label="Name"><TextInput value={name} maxLength={60} placeholder="Rent, internet, Netflix" onChange={(event) => setName(event.target.value)} /></Field>
        <Field label="Amount each month"><AmountInput large value={amount} onChange={setAmount} /></Field>
        <div>
          <div className="flex items-baseline justify-between px-1">
            <span className="label">Due day</span>
            <span className="num text-[17px] font-semibold">{ordinal(dueDay)}</span>
          </div>
          <Slider label="Due day" min={1} max={31} value={dueDay} describe={`${ordinal(dueDay)} of the month`} onChange={setDueDay} />
          {dueDay > 28 && <p className="px-1 text-[13px] text-ink-2">In shorter months it is due on the last day.</p>}
        </div>
        <Field label="Category">
          <Select value={category} onChange={(event) => setCategory(event.target.value as CategoryId)}>
            {CATEGORIES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
          </Select>
        </Field>
      </div>
    </Sheet>
  );
}

const ordinal = (day: number): string => {
  const suffix = day % 100 >= 11 && day % 100 <= 13 ? 'th' : (['th', 'st', 'nd', 'rd'][day % 10] ?? 'th');
  return `${day}${suffix}`;
};

/* -------------------------------------------------------------- accounts */

const ACCOUNT_TYPES: Array<{ value: AccountType; label: string }> = [
  { value: 'card', label: 'Card' }, { value: 'cash', label: 'Cash' }, { value: 'wallet', label: 'Wallet' }, { value: 'savings', label: 'Savings' },
];

export function AccountSheet({ account }: { account?: Account }) {
  const state = useAppState();
  const ui = useUi();
  const { close } = useSheet();
  const [name, setName] = useState(account?.name ?? '');
  const [type, setType] = useState<AccountType>(account?.type ?? 'card');
  const [balance, setBalance] = useState(Math.abs(account?.balance ?? 0));
  const [owed, setOwed] = useState((account?.balance ?? 0) < 0);
  const isDefault = account?.id === state.prefs.defaultAccountId;
  return (
    <Sheet
      title={account ? 'Edit account' : 'New account'}
      leading={account && state.accounts.length > 1 && <DeleteButton label="Delete account" onClick={() => {
        const undo = undoable(() => deleteAccount(account.id));
        close();
        ui.notify(`${account.name} deleted`, { undo });
      }} />}
      footer={<SaveButton disabled={!name.trim()} onClick={() => {
        const undo = undoable(() => saveAccount({ id: account?.id, name: name.trim(), type, balance: owed ? -balance : balance }));
        close();
        ui.notify(account ? `${name.trim()} updated` : `${name.trim()} added`, { undo });
      }}>{account ? 'Save changes' : 'Add account'}</SaveButton>}
    >
      <div className="space-y-4">
        <Field label={owed ? 'Amount owed' : 'Current balance'}><AmountInput large value={balance} onChange={setBalance} /></Field>
        <Segmented label="Balance direction" options={[{ value: 'have', label: 'I have this' }, { value: 'owe', label: 'I owe this' }]} value={owed ? 'owe' : 'have'} onChange={(value) => setOwed(value === 'owe')} />
        <Field label="Name"><TextInput value={name} maxLength={40} placeholder="Main card, cash, Vodafone Cash" onChange={(event) => setName(event.target.value)} /></Field>
        <div>
          <span className="label mb-1.5 block px-1">Type</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Account type">
            {ACCOUNT_TYPES.map(({ value, label }) => {
              const Icon = ACCOUNT_ICONS[value];
              return <Chip key={value} role="radio" selected={type === value} onClick={() => setType(value)}><Icon size={17} aria-hidden />{label}</Chip>;
            })}
          </div>
        </div>
        {account && !isDefault && (
          <button type="button" className="press btn btn-quiet btn-small w-full" onClick={() => {
            setPrefs({ defaultAccountId: account.id });
            ui.notify(`New purchases now come out of ${account.name}`);
          }}>Use by default for new purchases</button>
        )}
      </div>
    </Sheet>
  );
}

/* ----------------------------------------------------------------- goals */

const ICON_NAMES: Record<GoalIcon, string> = { shield: 'Safety', cpu: 'Tech', plane: 'Travel', car: 'Car', home: 'Home', gift: 'Gift', study: 'Study', star: 'Other' };

export function GoalSheet({ goal, now }: { goal?: Goal; now: Date }) {
  const ui = useUi();
  const money = useMoney();
  const { close } = useSheet();
  const [name, setName] = useState(goal?.name ?? '');
  const [icon, setIcon] = useState<GoalIcon>(goal?.icon ?? 'star');
  const [target, setTarget] = useState(goal?.target ?? 0);
  const [saved, setSaved] = useState(goal?.saved ?? 0);
  const [targetDate, setTargetDate] = useState(goal?.targetDate ?? '');
  const pace = goalPace({ id: '', name, icon, target, saved, targetDate: targetDate || undefined }, now);
  return (
    <Sheet
      title={goal ? 'Edit goal' : 'New goal'}
      leading={goal && <DeleteButton label="Delete goal" onClick={() => ui.open({
        type: 'confirm', title: `Delete ${goal.name}?`, action: 'Delete goal',
        message: goal.saved > 0 && !goal.demo ? `The ${money(goal.saved)} you saved goes back to your default account.` : 'Nothing has been saved in this goal yet.',
        onConfirm: () => {
          const undo = undoable(() => deleteGoal(goal.id));
          ui.closeAll();
          ui.notify(`${goal.name} deleted`, { undo });
        },
      })} />}
      footer={<SaveButton disabled={!name.trim() || !(target > 0)} onClick={() => {
        saveGoal({ id: goal?.id, name: name.trim(), icon, target, saved, targetDate: targetDate || undefined });
        close();
        ui.notify(goal ? `${name.trim()} updated` : `${name.trim()} created`);
      }}>{goal ? 'Save changes' : 'Create goal'}</SaveButton>}
    >
      <div className="space-y-4">
        <Field label="Name"><TextInput value={name} maxLength={60} placeholder="New PC part, trip, laptop" onChange={(event) => setName(event.target.value)} /></Field>
        <div className="grid grid-cols-4 gap-2" role="radiogroup" aria-label="Icon">
          {(Object.keys(GOAL_ICONS) as GoalIcon[]).map((value) => {
            const Icon = GOAL_ICONS[value];
            return (
              <button key={value} type="button" role="radio" aria-checked={icon === value} onClick={() => setIcon(value)}
                className={`press flex flex-col items-center gap-1 rounded-[18px] border py-2.5 text-[12px] font-medium ${icon === value ? 'border-accent-ink bg-accent-soft' : 'border-transparent bg-fill'}`}>
                <Icon size={21} strokeWidth={1.8} aria-hidden />{ICON_NAMES[value]}
              </button>
            );
          })}
        </div>
        <Field label="Target"><AmountInput large value={target} onChange={setTarget} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Saved so far"><AmountInput value={saved} onChange={setSaved} /></Field>
          <Field label="Target date"><input type="date" className="field" min={dayKey(now)} value={targetDate} onChange={(event) => setTargetDate(event.target.value)} /></Field>
        </div>
        <p className="num px-1 text-[14px] text-ink-2">
          {pace.perMonth !== null && target > 0 ? `Put away ${money(pace.perMonth, { decimals: 'none' })} a month to get there on time.` : 'Money saved here counts towards your net worth, separately from your accounts.'}
        </p>
      </div>
    </Sheet>
  );
}

export function ContributeSheet({ goalId, now }: { goalId: string; now: Date }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const { close } = useSheet();
  const [goal] = useState(() => state.goals.find((item) => item.id === goalId));
  const [amount, setAmount] = useState(0);
  const [accountId, setAccountId] = useState(state.prefs.defaultAccountId);
  const [direction, setDirection] = useState<'in' | 'out'>('in');
  if (!goal) return null;
  const account = state.accounts.find((item) => item.id === accountId);
  const pace = goalPace(goal, now);
  const tooMuch = direction === 'out' && amount > goal.saved;
  const after = Math.min(1, Math.max(0, (goal.saved + (direction === 'in' ? amount : -amount)) / goal.target));
  const quick = [...new Set([pace.perMonth, pace.remaining / 4, pace.remaining].map((value) => Math.ceil(value ?? 0)))].filter((value) => value > 0);
  return (
    <Sheet title={goal.name} footer={
      <SaveButton disabled={!(amount > 0) || tooMuch} onClick={() => {
        const undo = undoable(() => contribute(goal.id, direction === 'in' ? amount : -amount, accountId));
        close();
        ui.notify(direction === 'in' ? `${money(amount)} added to ${goal.name}` : `${money(amount)} moved back to ${account?.name ?? 'your account'}`, { undo });
      }}>{direction === 'in' ? 'Add money' : 'Take money out'}</SaveButton>
    }>
      <div className="space-y-4">
        {goal.saved > 0 && <Segmented label="Direction" options={[{ value: 'in', label: 'Add money' }, { value: 'out', label: 'Take out' }]} value={direction} onChange={setDirection} />}
        <div>
          <p className="num mb-2 flex justify-between text-[14px]"><span>{money(goal.saved)} <span className="text-ink-2">of {money(goal.target)}</span></span><span className="font-semibold">{Math.floor(after * 100)}%</span></p>
          <Bar ratio={after} color="var(--c-transport)" label="Progress after this" height={10} />
        </div>
        <AmountInput large aria-label="Amount" value={amount} onChange={setAmount} />
        {direction === 'in' && quick.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {quick.map((value) => <Chip key={value} role="radio" selected={amount === value} onClick={() => setAmount(value)}><span className="num">{money(value)}</span></Chip>)}
          </div>
        )}
        <Field label={direction === 'in' ? 'From' : 'To'}
          error={tooMuch ? `This goal only has ${money(goal.saved)}.` : undefined}
          hint={direction === 'in' && account && amount > account.balance ? `${account.name} has ${money(account.balance)}, so it will go below zero.` : 'Moving money to a goal is not counted as spending.'}>
          <Select value={accountId} onChange={(event) => setAccountId(event.target.value)}>
            {state.accounts.map((item) => <option key={item.id} value={item.id}>{item.name} · {money(item.balance)}</option>)}
          </Select>
        </Field>
      </div>
    </Sheet>
  );
}

export function ConfirmSheet({ title, message, action, onConfirm }: { title: string; message: string; action: string; onConfirm: () => void }) {
  const { close } = useSheet();
  return (
    <Sheet title={title}>
      <p className="mb-5 text-center text-[16px] text-ink-2">{message}</p>
      <div className="space-y-2.5">
        <button type="button" className="press btn btn-danger w-full" onClick={() => { close(); onConfirm(); }}>{action}</button>
        <button type="button" className="press btn btn-quiet w-full" onClick={close}>Cancel</button>
      </div>
    </Sheet>
  );
}
