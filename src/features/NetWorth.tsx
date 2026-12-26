import { Check, PartyPopper, Plus, Target } from 'lucide-react';
import { ACCOUNT_ICONS, GOAL_ICONS, Tile } from '../components/icons';
import { BigMoney, Card, Empty, Ring, Row, TextButton, useMoney } from '../components/ui';
import { fromDayKey, monthYear } from '../lib/dates';
import { goalPace, netWorth } from '../lib/finance';
import { useAppState } from '../lib/store';
import type { Goal } from '../lib/types';
import { useUi } from '../ui';
import { Stat } from './Budget';

const TYPE_LABEL = { card: 'Card', cash: 'Cash', wallet: 'Mobile wallet', savings: 'Savings account' };

export function NetWorth({ now }: { now: Date }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const worth = netWorth(state);

  return (
    <div className="rise space-y-3.5">
      <Card label="Net worth">
        <p className="label">Total balance</p>
        <div className={`mt-1 mb-4 ${worth.total < 0 ? 'text-bad-ink' : ''}`}><BigMoney value={worth.total} from={0} max={56} /></div>
        <dl className="num grid grid-cols-2 gap-2">
          <Stat label="In accounts" value={money(worth.accounts)} />
          <Stat label="Set aside in goals" value={money(worth.goals)} />
        </dl>
      </Card>

      <Card title="Accounts" action={<TextButton onClick={() => ui.open({ type: 'account' })}><Plus size={17} aria-hidden />Add</TextButton>}>
        <div className="rows -mb-2">
          {state.accounts.map((account) => (
            <Row
              key={account.id}
              icon={<Tile icon={ACCOUNT_ICONS[account.type]} color="var(--c-transport)" />}
              title={account.name}
              detail={account.id === state.prefs.defaultAccountId ? `${TYPE_LABEL[account.type]}, used by default` : TYPE_LABEL[account.type]}
              value={<span className={`text-[16px] font-semibold ${account.balance < 0 ? 'text-bad-ink' : 'text-ink'}`}>{money(account.balance)}</span>}
              onClick={() => ui.open({ type: 'account', account })}
            />
          ))}
        </div>
      </Card>

      <Card title="Savings goals" action={state.goals.length > 0 && <TextButton onClick={() => ui.open({ type: 'goal' })}><Plus size={17} aria-hidden />New goal</TextButton>}>
        {state.goals.length ? (
          <ul className="rows -my-2">{state.goals.map((goal) => <GoalRow key={goal.id} goal={goal} now={now} />)}</ul>
        ) : (
          <Empty icon={Target} title="Save for something"
            action={<button type="button" className="press btn btn-primary" onClick={() => ui.open({ type: 'goal' })}><Plus size={19} aria-hidden />Create a goal</button>}>
            A trip, a new graphics card, a safety net. Give it a number and watch it fill.
          </Empty>
        )}
      </Card>
    </div>
  );
}

function GoalRow({ goal, now }: { goal: Goal; now: Date }) {
  const ui = useUi();
  const money = useMoney();
  const pace = goalPace(goal, now);
  const Icon = GOAL_ICONS[goal.icon];
  const color = pace.done ? 'var(--good)' : 'var(--c-transport)';
  const detail = pace.done
    ? 'Goal reached'
    : pace.daysLeft !== null && pace.daysLeft <= 0
      ? `${money(pace.remaining, { decimals: 'none' })} to go, date has passed`
      : pace.perMonth !== null
        ? `${money(pace.perMonth, { decimals: 'none' })} a month until ${monthYear(fromDayKey(goal.targetDate!))}`
        : `${money(pace.remaining, { decimals: 'none' })} to go`;
  return (
    <li className="flex items-center gap-3.5 py-3.5">
      <button type="button" className="press press-soft flex min-w-0 flex-1 items-center gap-3.5 text-start" onClick={() => ui.open({ type: 'goal', goal })}>
        <Ring ratio={pace.progress} color={color} size={66} label={`${goal.name} progress`}>
          {pace.done ? <Check size={24} strokeWidth={2.6} className="text-good-ink" aria-hidden /> : <Icon size={23} strokeWidth={1.7} className="text-ink-2" aria-hidden />}
        </Ring>
        <span className="num min-w-0 flex-1">
          <span className="flex items-baseline justify-between gap-2">
            <span className="truncate text-[16px] font-semibold">{goal.name}</span>
            <span className="text-[14px] font-semibold text-ink-2">{Math.floor(pace.progress * 100)}%</span>
          </span>
          <span className="block text-[14px]">{money(goal.saved, { decimals: 'none' })} <span className="text-ink-2">of {money(goal.target, { decimals: 'none' })}</span></span>
          <span className={`flex items-center gap-1 text-[13px] ${pace.done ? 'text-good-ink' : 'text-ink-2'}`}>
            {pace.done && <PartyPopper size={14} aria-hidden />}{detail}
          </span>
        </span>
      </button>
      <button type="button" className="press grid size-11 shrink-0 place-items-center rounded-full bg-accent-soft text-accent-ink" aria-label={`Add money to ${goal.name}`}
        onClick={() => ui.open({ type: 'contribute', goalId: goal.id })}>
        <Plus size={21} strokeWidth={2.2} />
      </button>
    </li>
  );
}
