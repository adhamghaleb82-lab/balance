import {
  Briefcase, Bus, CarFront, CarTaxiFront, ChevronLeft, Coins, Footprints, Gamepad2, HandCoins, Laptop, Layers, PiggyBank, Rocket, Search,
  Share, ShieldCheck, ShoppingBag, SquarePlus, UsersRound, X, type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { CategoryTile, Tile } from '../components/icons';
import { AmountInput, Bar, Card, Chip, Field, Slider } from '../components/ui';
import { applyPlan, loadDemo, type PlanDraft } from '../lib/actions';
import { CATEGORIES } from '../lib/categories';
import { CURRENCIES, currencyOf, formatMoney, round } from '../lib/currency';
import { DEFAULT_QUIZ, limitsFrom } from '../lib/plan';
import { haptic, isIosBrowserTab } from '../lib/platform';
import { getState } from '../lib/store';
import type { CategoryId, IncomeSource, QuizAnswers } from '../lib/types';
import { PlanCard } from './PlanCard';

const STEPS = ['welcome', 'currency', 'income', 'top', 'eatingOut', 'commute', 'subscriptions', 'spare', 'targets', 'plan'] as const;
type Step = (typeof STEPS)[number];
type QuizStep = 'top' | 'eatingOut' | 'commute' | 'subscriptions' | 'spare';

const SOURCES: ReadonlyArray<{ value: IncomeSource; label: string; icon: LucideIcon }> = [
  { value: 'allowance', label: 'Allowance', icon: HandCoins },
  { value: 'salary', label: 'Salary', icon: Briefcase },
  { value: 'freelance', label: 'Freelance', icon: Laptop },
  { value: 'side-hustle', label: 'Side hustle', icon: Rocket },
  { value: 'multiple', label: 'Multiple', icon: Layers },
];

const QUIZ: {
  [K in Exclude<QuizStep, 'top'>]: { title: string; options: Array<{ value: QuizAnswers[K]; label: string; detail?: string; icon?: LucideIcon }> };
} = {
  eatingOut: {
    title: 'How often do you order in or eat out?',
    options: [
      { value: 0, label: 'Rarely', detail: 'I mostly eat at home' },
      { value: 1, label: 'Once or twice a week' },
      { value: 2, label: 'Three to five times a week' },
      { value: 3, label: 'Almost every day' },
    ],
  },
  commute: {
    title: 'How do you usually get around?',
    options: [
      { value: 'walk', label: 'Walk or cycle', icon: Footprints },
      { value: 'public', label: 'Public transport', icon: Bus },
      { value: 'rides', label: 'Ride-hailing or taxis', icon: CarTaxiFront },
      { value: 'car', label: 'My own car', icon: CarFront },
    ],
  },
  subscriptions: {
    title: 'How many subscriptions do you pay for?',
    options: [
      { value: 0, label: 'None' },
      { value: 1, label: 'One or two' },
      { value: 2, label: 'Three to five' },
      { value: 3, label: 'Six or more', detail: 'Or I have lost count' },
    ],
  },
  spare: {
    title: 'Money left at the end of the month. What happens?',
    options: [
      { value: 'save', label: 'I save it', icon: PiggyBank },
      { value: 'play', label: 'Games or entertainment', icon: Gamepad2 },
      { value: 'shop', label: 'I buy something nice', icon: ShoppingBag },
      { value: 'social', label: 'Out with friends', icon: UsersRound },
    ],
  },
};

const isQuiz = (step: Step): step is QuizStep => step === 'top' || step in QUIZ;

function initialDraft(fresh: boolean): PlanDraft {
  const { prefs, profile, accounts, budget, limits } = getState();
  if (fresh) {
    return {
      currency: prefs.currency, incomeSource: 'salary', income: 0, balances: { card: 0, cash: 0, wallet: 0 }, quiz: { ...DEFAULT_QUIZ },
      save: 0, emergency: 0, budget: 0, limits: limitsFrom(0, DEFAULT_QUIZ),
    };
  }
  return {
    currency: prefs.currency, incomeSource: profile.incomeSource, income: profile.monthlyIncome,
    balances: Object.fromEntries(accounts.map((account) => [account.id, account.balance])),
    quiz: profile.quiz, save: profile.savePerMonth, emergency: profile.emergencyPerMonth, budget, limits,
  };
}

/** mode: first (new user), keep (refresh the plan), reset (wipe, but only once the wizard is finished). */
export function Onboarding({ mode, onDone }: { mode: 'first' | 'keep' | 'reset'; onDone: (finished: boolean) => void }) {
  const [draft, setDraft] = useState(() => initialDraft(mode !== 'keep'));
  const [index, setIndex] = useState(mode === 'first' ? 0 : 1);
  const [direction, setDirection] = useState(1);
  const targetsTouched = useRef(mode === 'keep');
  const body = useRef<HTMLDivElement>(null);
  const step = STEPS[index]!;
  const patch = (next: Partial<PlanDraft>): void => setDraft((current) => ({ ...current, ...next }));
  const accounts = mode === 'keep' ? getState().accounts : null;

  const go = (move: 1 | -1): void => {
    haptic();
    const next = STEPS[index + move];
    if (next === 'targets' && move === 1 && !targetsTouched.current && draft.income > 0) {
      // A gentle 70 / 20 / 10 starting point, in tidy amounts.
      const tidy = 10 ** Math.max(0, Math.floor(Math.log10(draft.income)) - 2);
      const save = Math.round((draft.income * 0.2) / tidy) * tidy;
      const emergency = Math.round((draft.income * 0.1) / tidy) * tidy;
      patch({ save, emergency, budget: round(draft.income - save - emergency) });
    }
    if (next === 'plan') patch({ limits: limitsFrom(draft.budget, draft.quiz) });
    setDirection(move);
    setIndex(index + move);
  };
  useEffect(() => {
    body.current?.scrollTo(0, 0);
    body.current?.querySelector<HTMLElement>('h1')?.focus({ preventScroll: true });
  }, [index]);

  const finish = (demo: boolean): void => {
    const now = new Date();
    applyPlan(draft, mode === 'keep' ? 'keep' : 'reset', now);
    if (demo) loadDemo(now);
    onDone(true);
  };

  const canContinue = {
    welcome: true, currency: true, income: draft.income > 0 || Object.values(draft.balances).some((value) => value > 0), top: draft.quiz.top.length > 0, eatingOut: true, commute: true,
    subscriptions: true, spare: true, targets: draft.budget > 0, plan: true,
  }[step];

  return (
    <div className="absolute inset-0 z-20 flex flex-col" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
      {step !== 'welcome' && (
        <div className="column flex h-12 shrink-0 items-center gap-3 px-4">
          <button
            type="button"
            className="press grid size-11 place-items-center rounded-full bg-fill"
            aria-label={index === 1 && mode !== 'first' ? 'Close' : 'Back'}
            onClick={() => (index === 1 && mode !== 'first' ? onDone(false) : go(-1))}
          >
            {index === 1 && mode !== 'first' ? <X size={20} /> : <ChevronLeft size={22} />}
          </button>
          <div className="flex-1">
            <Bar ratio={index / (STEPS.length - 1)} color="var(--accent)" label="Setup progress" height={5} />
          </div>
          <span className="num w-11 text-end text-[13px] text-ink-2">{index}/{STEPS.length - 1}</span>
        </div>
      )}
      <div ref={body} className="scroller fade-end !relative min-h-0 flex-1">
        <div key={step} className="step-in column px-5 pt-6 pb-8" style={{ '--direction': direction } as CSSProperties}>
          {step === 'welcome' && <Welcome />}
          {step === 'currency' && <CurrencyStep value={draft.currency} onChange={(currency) => patch({ currency })} />}
          {step === 'income' && (
            <>
              <Heading title="What comes in each month?">Round numbers are fine. You can change them any time.</Heading>
              <div className="mb-5 flex flex-wrap gap-2" role="radiogroup" aria-label="Income source">
                {SOURCES.map(({ value, label, icon: Icon }) => (
                  <Chip key={value} role="radio" selected={draft.incomeSource === value} onClick={() => patch({ incomeSource: value })}>
                    <Icon size={17} aria-hidden />{label}
                  </Chip>
                ))}
              </div>
              <div className="space-y-5">
                <Field label="Monthly income">
                  <AmountInput large currency={draft.currency} value={draft.income} onChange={(income) => patch({ income })} />
                </Field>
                <Field label="Balance on your card now">
                  <AmountInput large currency={draft.currency} value={draft.balances[accounts?.[0]?.id ?? 'card'] ?? 0}
                    onChange={(value) => patch({ balances: { ...draft.balances, [accounts?.[0]?.id ?? 'card']: value } })} />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  {(accounts ? accounts.slice(1, 3) : [{ id: 'cash', name: 'Cash' }, { id: 'wallet', name: 'Mobile wallet' }]).map((account) => (
                    <Field key={account.id} label={`${account.name} (optional)`}>
                      <AmountInput currency={draft.currency} value={draft.balances[account.id] ?? 0}
                        onChange={(value) => patch({ balances: { ...draft.balances, [account.id]: value } })} />
                    </Field>
                  ))}
                </div>
              </div>
            </>
          )}
          {step === 'top' && (
            <>
              <Heading title="Where does your money mostly go?">Pick up to three, biggest first.</Heading>
              <div className="grid grid-cols-2 gap-2.5">
                {CATEGORIES.map(({ id, label }) => {
                  const rank = draft.quiz.top.indexOf(id);
                  return (
                    <Choice key={id} role="checkbox" selected={rank >= 0} disabled={rank < 0 && draft.quiz.top.length >= 3} tile={<CategoryTile category={id} size={38} />}
                      label={label} badge={rank >= 0 ? String(rank + 1) : undefined}
                      onClick={() => {
                        const top: CategoryId[] = rank >= 0 ? draft.quiz.top.filter((item) => item !== id) : [...draft.quiz.top, id];
                        patch({ quiz: { ...draft.quiz, top } });
                      }} />
                  );
                })}
              </div>
            </>
          )}
          {isQuiz(step) && step !== 'top' && <QuizQuestion step={step} quiz={draft.quiz} onAnswer={(quiz) => patch({ quiz })} />}
          {step === 'targets' && (
            <Targets draft={draft} onChange={(next) => { targetsTouched.current = true; patch(next); }} />
          )}
          {step === 'plan' && (
            <>
              <Heading title="Your financial plan">Built from your answers. Everything stays on this phone.</Heading>
              <PlanCard draft={draft} />
            </>
          )}
        </div>
      </div>
      <div className="column shrink-0 px-5 pt-3" style={{ paddingBottom: 'calc(max(var(--safe-bottom), 14px) + 6px + var(--keyboard))' }}>
        {step === 'plan' ? (
          mode === 'keep' ? (
            <button type="button" className="press btn btn-primary w-full" onClick={() => finish(false)}>Use this plan</button>
          ) : (
            <div className="space-y-2.5">
              <button type="button" className="press btn btn-primary w-full" onClick={() => finish(false)}>Start fresh</button>
              <button type="button" className="press btn btn-quiet w-full" onClick={() => finish(true)}>Start with sample data</button>
              <p className="text-center text-[13px] text-ink-2">Samples fill the charts. Remove them any time in Settings.</p>
            </div>
          )
        ) : (
          <button type="button" className="press btn btn-primary w-full" disabled={!canContinue} onClick={() => go(1)}>
            {step === 'welcome' ? 'Get started' : step === 'targets' ? 'Build my plan' : 'Continue'}
          </button>
        )}
      </div>
    </div>
  );
}

function Heading({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="mb-6">
      <h1 tabIndex={-1} className="text-[30px] leading-[1.12] font-bold tracking-[-0.028em] text-balance outline-none">{title}</h1>
      {children && <p className="mt-2 text-[16px] text-ink-2">{children}</p>}
    </div>
  );
}

function Welcome() {
  const inTab = isIosBrowserTab();
  return (
    <div className="flex min-h-[62vh] flex-col justify-center">
      <img src="./icons/icon.svg" alt="" width={84} height={84} className="mb-7 rounded-[24px] shadow-xl" />
      <h1 tabIndex={-1} className="text-[42px] leading-[1.02] font-bold tracking-[-0.04em] text-balance outline-none">Know where your money goes.</h1>
      <p className="mt-4 text-[17px] text-ink-2">Answer a few questions and get a budget that fits how you really spend. It takes about two minutes.</p>
      {inTab && (
        <div className="glass mt-7 rounded-[24px] p-4">
          <h2 className="text-[16px] font-semibold">Add to your Home Screen first</h2>
          <p className="mt-1 text-[14px] text-ink-2">iPhone keeps Safari and Home Screen apps apart. What you enter here will not appear in the installed app.</p>
          <ol className="mt-3 space-y-2 text-[15px]">
            <li className="flex items-center gap-2.5"><Share size={18} className="text-accent-ink" aria-hidden />Tap Share in Safari</li>
            <li className="flex items-center gap-2.5"><SquarePlus size={18} className="text-accent-ink" aria-hidden />Choose Add to Home Screen</li>
          </ol>
        </div>
      )}
    </div>
  );
}

export function CurrencyList({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  const [query, setQuery] = useState('');
  const wanted = query.trim().toLowerCase();
  const matches = CURRENCIES.filter(({ code, name, symbol }) => `${code} ${name} ${symbol}`.toLowerCase().includes(wanted));
  const ordered = wanted ? matches : [currencyOf(value), ...matches.filter((currency) => currency.code !== value)];
  const [first] = useState(ordered[0]);
  const shown = wanted ? matches : [first!, ...CURRENCIES.filter((currency) => currency !== first)];
  return (
    <>
      <label className="field mb-3 flex items-center gap-2.5">
        <Search size={18} className="shrink-0 text-ink-3" aria-hidden />
        <input type="search" aria-label="Search currencies" placeholder="Search currency" className="w-full bg-transparent outline-none" value={query}
          autoComplete="off" autoCorrect="off" onChange={(event) => setQuery(event.target.value)} />
      </label>
      <div role="radiogroup" aria-label="Currency" className="rows rounded-[24px] bg-fill px-3.5">
        {shown.map(({ code, name, symbol }) => (
          <button key={code} type="button" role="radio" aria-checked={code === value} className="flex min-h-[58px] w-full items-center gap-3 text-start"
            onClick={() => { haptic(); onChange(code); }}>
            <span className="grid h-9 w-12 shrink-0 place-items-center rounded-[12px] bg-fill text-[14px] font-semibold" aria-hidden>{symbol}</span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[16px] font-medium">{name}</span>
              <span className="block text-[13px] text-ink-2">{code}</span>
            </span>
            <span aria-hidden className={`grid size-6 place-items-center rounded-full border-2 ${code === value ? 'border-accent bg-accent' : 'border-fill-2'}`}>
              {code === value && <span className="size-2 rounded-full bg-white" />}
            </span>
          </button>
        ))}
        {shown.length === 0 && <p className="py-6 text-center text-[15px] text-ink-2">No currency matches “{query.trim()}”.</p>}
      </div>
    </>
  );
}

function CurrencyStep({ value, onChange }: { value: string; onChange: (code: string) => void }) {
  return (
    <>
      <Heading title="Which currency do you use?" />
      <CurrencyList value={value} onChange={onChange} />
    </>
  );
}

function Choice({ selected, onClick, label, detail, tile, badge, role, disabled }: {
  selected: boolean; onClick: () => void; label: string; detail?: string; tile?: ReactNode; badge?: string; role: 'radio' | 'checkbox'; disabled?: boolean;
}) {
  return (
    <button
      type="button" role={role} aria-checked={selected} disabled={disabled}
      className={`glass press press-soft relative flex min-h-[64px] w-full items-center gap-3 rounded-[24px] p-3 text-start disabled:opacity-45 ${selected ? '!border-accent-ink !bg-accent-soft' : ''}`}
      onClick={() => { haptic(); onClick(); }}
    >
      {tile}
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-tight font-medium">{label}</span>
        {detail && <span className="mt-0.5 block text-[13px] text-ink-2">{detail}</span>}
      </span>
      {badge && <span className="num absolute -end-1.5 -top-1.5 grid size-6 place-items-center rounded-full bg-accent text-[13px] font-bold text-white">{badge}</span>}
    </button>
  );
}

function QuizQuestion<K extends Exclude<QuizStep, 'top'>>({ step, quiz, onAnswer }: { step: K; quiz: QuizAnswers; onAnswer: (quiz: QuizAnswers) => void }) {
  const { title, options } = QUIZ[step];
  return (
    <>
      <Heading title={title} />
      <div className="space-y-2.5" role="radiogroup" aria-label={title}>
        {options.map(({ value, label, detail, icon }) => (
          <Choice key={String(value)} role="radio" selected={quiz[step] === value} label={label} detail={detail}
            tile={icon && <Tile icon={icon} color="var(--c-transport)" size={38} />}
            onClick={() => onAnswer({ ...quiz, [step]: value })} />
        ))}
      </div>
    </>
  );
}

const TARGETS = [
  { key: 'save', label: 'Save', detail: 'Goals and the future', color: 'var(--c-transport)', icon: PiggyBank },
  { key: 'emergency', label: 'Emergency fund', detail: 'For the unexpected', color: 'var(--c-groceries)', icon: ShieldCheck },
  { key: 'budget', label: 'Spend', detail: 'Your monthly budget', color: 'var(--c-food)', icon: Coins },
] as const;

function Targets({ draft, onChange }: { draft: PlanDraft; onChange: (next: Partial<PlanDraft>) => void }) {
  const left = round(draft.income - draft.save - draft.emergency - draft.budget);
  const total = Math.max(draft.income, draft.save + draft.emergency + draft.budget, 1);
  const stepSize = 10 ** Math.max(0, Math.floor(Math.log10(Math.max(draft.income, 1))) - 2);
  const money = (value: number): string => formatMoney(value, draft.currency);
  return (
    <>
      <Heading title="Give your money a job">{draft.income ? `You earn ${money(draft.income)} a month. Decide where it goes.` : 'Decide what to spend and what to keep.'}</Heading>
      <Card label="How your income is split" className="mb-3">
        <div className="flex h-3 gap-[2px] overflow-hidden rounded-full" aria-hidden>
          {TARGETS.map(({ key, color }) => (
            <span key={key} className="rounded-[4px] transition-[width] duration-300" style={{ width: `${(draft[key] / total) * 100}%`, background: color }} />
          ))}
          <span className="flex-1 rounded-[4px] bg-fill" />
        </div>
        <p className={`num mt-3 text-[15px] font-medium ${left < 0 ? 'text-bad-ink' : ''}`} role="status">
          {left === 0 ? 'Every bit of your income has a job.' : left > 0 ? `${money(left)} is still unassigned.` : `That is ${money(-left)} more than you earn.`}
        </p>
      </Card>
      <div className="space-y-3">
        {TARGETS.map(({ key, label, detail, color, icon }) => (
          <div key={key} className="glass rounded-[28px] p-4">
            <div className="mb-2 flex items-center gap-3">
              <Tile icon={icon} color={color} size={40} />
              <div className="min-w-0 flex-1">
                <h2 className="text-[16px] font-semibold">{label}</h2>
                <p className="num text-[13px] text-ink-2">{draft.income ? `${Math.round((draft[key] / draft.income) * 100)}% of income` : detail}</p>
              </div>
              <div className="w-[150px]">
                <AmountInput aria-label={`${label} per month`} currency={draft.currency} value={draft[key]} onChange={(value) => onChange({ [key]: value })} />
              </div>
            </div>
            {draft.income > 0 && <Slider label={`${label} per month`} min={0} max={draft.income} step={stepSize} value={Math.min(draft[key], draft.income)} describe={money(draft[key])}
              onChange={(value) => onChange({ [key]: value })} />}
          </div>
        ))}
      </div>
    </>
  );
}
