import { ChartPie, CircleCheck, House, Info, Landmark, Plus, ReceiptText, ScanText, Settings2, TrendingUp, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { SheetContext } from './components/Sheet';
import { useMoney } from './components/ui';
import { AutoTrackSheet, CapturedSheet, GuideSheet, isKnown, toTransaction } from './features/AutoTrack';
import { Bills } from './features/Bills';
import { Budget } from './features/Budget';
import { AccountSheet, BillSheet, BudgetSheet, ConfirmSheet, ContributeSheet, GoalSheet, LimitSheet } from './features/Editors';
import { Forecast } from './features/Forecast';
import { Home } from './features/Home';
import { NetWorth } from './features/NetWorth';
import { Onboarding } from './features/Onboarding';
import { CurrencySheet, PlanSheet, RetakeSheet, SettingsSheet } from './features/Settings';
import { TransactionSheet, TransactionsSheet } from './features/TransactionSheets';
import { useKeyboardInset, useNow } from './hooks';
import { addTransactions } from './lib/actions';
import { longDay } from './lib/dates';
import { parseDeepLink } from './lib/deeplink';
import { haptic, isIosBrowserTab, reducedMotion } from './lib/platform';
import { getState, onSaveFailed, undoable, useAppState } from './lib/store';
import type { TabId, ThemePref, Timeframe } from './lib/types';
import { useUi, type OpenSheet, type SheetSpec } from './ui';

const TABS: ReadonlyArray<{ id: TabId; label: string; icon: LucideIcon }> = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'budget', label: 'Budget', icon: ChartPie },
  { id: 'bills', label: 'Bills', icon: ReceiptText },
  { id: 'worth', label: 'Net Worth', icon: Landmark },
  { id: 'forecast', label: 'Forecast', icon: TrendingUp },
];

export function App() {
  const state = useAppState();
  const ui = useUi();
  const now = useNow();
  useKeyboardInset();
  useTheme(state.prefs.theme);
  useIncomingLink();
  useEffect(() => onSaveFailed(() => ui.notify('Not saved. Your phone is out of storage for this app.', { tone: 'bad' })), [ui.notify]);

  const wizard = !state.onboarded ? 'first' : ui.retake;
  const covered = ui.sheets.some((sheet) => sheet.state === 'open');
  return (
    <div className="shell">
      <div className="mesh" aria-hidden />
      <div inert={covered} className="absolute inset-0">
        {wizard ? (
          <Onboarding key={wizard} mode={wizard} onDone={(finished) => {
            ui.setRetake(null);
            if (finished) {
              ui.setTab('home');
              if (wizard !== 'first') ui.notify('Your plan is up to date');
            }
          }} />
        ) : (
          <Main now={now} />
        )}
      </div>
      {ui.sheets.map((sheet) => <SheetSlot key={sheet.id} sheet={sheet} now={now} />)}
      <ToastView />
    </div>
  );
}

/* ------------------------------------------------------------------ main */

function greeting(now: Date): string {
  const hour = now.getHours();
  return hour < 5 ? 'Good night' : hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
}

function Main({ now }: { now: Date }) {
  const { tab, setTab, open } = useUi();
  const [frame, setFrame] = useState<Timeframe>('month');
  const index = TABS.findIndex((item) => item.id === tab);
  const [previous, setPrevious] = useState(index);
  const [direction, setDirection] = useState(1);
  if (previous !== index) {
    setDirection(index > previous ? 1 : -1);
    setPrevious(index);
  }

  const shell = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLElement>(null);
  const positions = useRef<Partial<Record<TabId, number>>>({});
  useLayoutEffect(() => {
    scroller.current?.scrollTo({ top: positions.current[tab] ?? 0, behavior: 'instant' });
  }, [tab]);

  const choose = (id: TabId): void => {
    haptic();
    if (id === tab) scroller.current?.scrollTo({ top: 0, behavior: reducedMotion() ? 'instant' : 'smooth' });
    else setTab(id);
  };
  const title = tab === 'home' ? greeting(now) : TABS[index]!.label;

  return (
    <div ref={shell} className="absolute inset-0">
      <main
        ref={scroller}
        className="scroller"
        onScroll={(event) => {
          const top = event.currentTarget.scrollTop;
          positions.current[tab] = top;
          shell.current?.toggleAttribute('data-scrolled', top > 34);
        }}
      >
        <div key={tab} className="tab-in column px-4" style={{ '--direction': direction, paddingTop: 'calc(var(--safe-top) + 10px)', paddingBottom: 'calc(max(var(--safe-bottom), 12px) + 104px)' } as CSSProperties}>
          <header className="mb-4 flex min-h-[52px] flex-col justify-center pe-[108px]">
            <p className="text-[13px] font-medium text-ink-2">{longDay(now)}</p>
            <h1 className="text-[30px] leading-[1.1] font-bold tracking-[-0.032em]">{title}</h1>
          </header>
          {tab === 'home' && <Home now={now} frame={frame} setFrame={setFrame} />}
          {tab === 'budget' && <Budget now={now} />}
          {tab === 'bills' && <Bills now={now} />}
          {tab === 'worth' && <NetWorth now={now} />}
          {tab === 'forecast' && <Forecast now={now} />}
        </div>
      </main>

      <div className="edge edge-top" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0" style={{ paddingTop: 'calc(var(--safe-top) + 12px)' }}>
        <div className="column flex h-12 items-center gap-2 px-4">
          <span className="compact-title flex-1 truncate text-[18px] font-semibold" aria-hidden>{TABS[index]!.label}</span>
          <HeaderButton label="Auto-Track" onClick={() => open({ type: 'autotrack' })}><ScanText size={21} strokeWidth={1.9} /></HeaderButton>
          <HeaderButton label="Settings" onClick={() => open({ type: 'settings' })}><Settings2 size={21} strokeWidth={1.9} /></HeaderButton>
        </div>
      </div>

      <div className="edge edge-bottom" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 bottom-0" style={{ paddingBottom: 'max(calc(var(--safe-bottom) - 8px), 12px)' }}>
        <div className="column flex items-center gap-2 px-3">
          <nav className="glass-strong pointer-events-auto relative grid h-[62px] flex-1 grid-cols-5 rounded-[31px] p-[5px]" aria-label="Main" style={{ '--index': index } as CSSProperties}>
            <span className="tab-thumb" aria-hidden />
            {TABS.map(({ id, label, icon: Icon }) => {
              const selected = id === tab;
              return (
                <button key={id} type="button" aria-current={selected ? 'page' : undefined} onClick={() => choose(id)}
                  className={`press relative flex min-w-0 flex-col items-center justify-center gap-[3px] rounded-[26px] ${selected ? 'text-accent-ink' : 'text-ink-2'}`}>
                  <Icon size={22} strokeWidth={selected ? 2.2 : 1.8} aria-hidden />
                  <span className="text-[10.5px] leading-none font-semibold tracking-[-0.01em] whitespace-nowrap">{label}</span>
                </button>
              );
            })}
          </nav>
          <button type="button" aria-label="Add a transaction" className="press btn-primary pointer-events-auto grid size-[62px] shrink-0 place-items-center rounded-full"
            onClick={() => { haptic(); open({ type: 'transaction' }); }}>
            <Plus size={28} strokeWidth={2.2} />
          </button>
        </div>
      </div>
    </div>
  );
}

function HeaderButton({ label, onClick, children }: { label: string; onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} className="glass-strong press pointer-events-auto grid size-[46px] shrink-0 place-items-center rounded-full" onClick={onClick}>
      {children}
    </button>
  );
}

/* ---------------------------------------------------------------- sheets */

function SheetSlot({ sheet, now }: { sheet: OpenSheet; now: Date }) {
  const { sheets, close } = useUi();
  const front = sheets.findLast((item) => item.state === 'open')?.id === sheet.id;
  const { id } = sheet;
  const [controls, setControls] = useState({ state: sheet.state, front, close: () => close(id) });
  if (controls.state !== sheet.state || controls.front !== front) setControls({ state: sheet.state, front, close: () => close(id) });
  return <SheetContext value={controls}>{renderSheet(sheet.spec, now)}</SheetContext>;
}

function renderSheet(spec: SheetSpec, now: Date): ReactNode {
  switch (spec.type) {
    case 'transaction': return <TransactionSheet tx={spec.tx} draft={spec.draft} />;
    case 'transactions': return <TransactionsSheet category={spec.category} timeframe={spec.timeframe} now={now} />;
    case 'autotrack': return <AutoTrackSheet items={spec.items} />;
    case 'captured': return <CapturedSheet items={spec.items} link={spec.link} />;
    case 'guide': return <GuideSheet />;
    case 'settings': return <SettingsSheet />;
    case 'currency': return <CurrencySheet />;
    case 'plan': return <PlanSheet />;
    case 'retake': return <RetakeSheet />;
    case 'budget': return <BudgetSheet />;
    case 'limit': return <LimitSheet category={spec.category} now={now} />;
    case 'bill': return <BillSheet bill={spec.bill} />;
    case 'account': return <AccountSheet account={spec.account} />;
    case 'goal': return <GoalSheet goal={spec.goal} now={now} />;
    case 'contribute': return <ContributeSheet goalId={spec.goalId} now={now} />;
    case 'confirm': return <ConfirmSheet title={spec.title} message={spec.message} action={spec.action} onConfirm={spec.onConfirm} />;
  }
}

function ToastView() {
  const { toast, notify, dismissToast } = useUi();
  const Icon = toast?.tone === 'bad' ? TriangleAlert : toast?.tone === 'info' ? Info : CircleCheck;
  return (
    <div role="status" aria-live="polite">
      {toast && (
        <div key={toast.id} className="toast flex min-h-[52px] items-center gap-2.5 py-1.5 ps-4 pe-2" data-state={toast.state}>
          <Icon size={20} className={toast.tone === 'bad' ? 'shrink-0 text-[#ff8a8a]' : 'shrink-0 text-[#5ccf5f]'} aria-hidden />
          <span className="num min-w-0 flex-1 py-1 pe-2 text-[15px] leading-tight font-medium">{toast.text}</span>
          {toast.undo && (
            <button type="button" className="press min-h-11 rounded-full bg-white/12 px-4 text-[15px] font-semibold text-[#8fc0ff]"
              onClick={() => (toast.undo!() ? dismissToast() : notify('Something else changed since, so this can no longer be undone', { tone: 'info' }))}>
              Undo
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/* --------------------------------------------------------------- effects */

function useTheme(theme: ThemePref): void {
  const first = useRef(true);
  useLayoutEffect(() => {
    const media = matchMedia('(prefers-color-scheme: dark)');
    const root = document.documentElement;
    const apply = (): void => {
      const next = theme === 'dark' || (theme === 'system' && media.matches) ? 'dark' : 'light';
      const paint = (): void => {
        root.dataset.theme = next;
        document.getElementById('theme-color')?.setAttribute('content', next === 'dark' ? '#07090d' : '#e9eef6');
      };
      if (first.current || root.dataset.theme === next || document.hidden || !document.startViewTransition || reducedMotion()) paint();
      else document.startViewTransition(paint);
      first.current = false;
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

const PENDING_KEY = 'balance:pending-link';

/** Taken once at startup and removed from the address bar, so a reload never logs a purchase twice. */
let search = location.search;
if (search) history.replaceState(null, '', location.pathname + location.hash);

function useIncomingLink(): void {
  const { onboarded } = useAppState();
  const { open, notify, setTab } = useUi();
  const money = useMoney();

  useEffect(() => {
    if (!onboarded) {
      if (!search) return;
      const { prefs, merchantRules } = getState();
      const link = parseDeepLink(search, { currency: prefs.currency, rules: merchantRules });
      if (link?.kind === 'transactions') {
        if (isIosBrowserTab()) {
          const params = new URLSearchParams(search);
          const text = params.has('add_tx') ? null : (params.get('sms') ?? params.get('text') ?? params.get('alert'));
          open({ type: 'captured', items: link.items, link: text ?? `${location.origin}${location.pathname}${search}` });
        } else {
          // Hold on to it until setup is finished.
          localStorage.setItem(PENDING_KEY, search);
        }
      }
      search = '';
      return;
    }

    const query = search || (localStorage.getItem(PENDING_KEY) ?? '');
    search = '';
    localStorage.removeItem(PENDING_KEY);
    const { prefs, merchantRules } = getState();
    const link = query ? parseDeepLink(query, { currency: prefs.currency, rules: merchantRules }) : null;
    if (!link) return;
    if (link.kind === 'tab') return setTab(link.tab);
    if (link.kind === 'add') return open({ type: 'transaction' });

    const fresh = link.items.filter((item) => !isKnown(item));
    const ready = fresh.filter((item) => item.status === 'ready');
    const unclear = fresh.filter((item) => item.status !== 'ready');
    if (unclear.length) open({ type: 'autotrack', items: unclear });
    if (ready.length) {
      const now = new Date();
      const undo = undoable(() => addTransactions(ready.map((item) => toTransaction(item, 'shortcut', now))));
      const where = isIosBrowserTab() ? ' in this Safari tab' : '';
      notify(ready.length === 1 ? `${ready[0]!.merchant || 'Transaction'}, ${money(ready[0]!.amount!)} logged${where}` : `${ready.length} transactions logged${where}`, { undo });
    }
    if (!fresh.length) notify('Already logged, so nothing was added', { tone: 'info' });
    // Runs when setup finishes, not on every render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onboarded]);
}
