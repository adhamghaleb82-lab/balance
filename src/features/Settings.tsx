import {
  Coins, Database, FileDown, FileJson, FileUp, RefreshCw, RotateCcw, ScrollText, Smartphone, Sparkles, Trash2, type LucideIcon,
} from 'lucide-react';
import { useRef, useState, type ReactNode } from 'react';
import { Sheet, useSheet } from '../components/Sheet';
import { Row, Segmented } from '../components/ui';
import { clearDemo, hasDemo, loadDemo, resetAll, setPrefs } from '../lib/actions';
import { fromBackup, saveFile, toBackup, toCsv } from '../lib/backup';
import { currencyOf } from '../lib/currency';
import { dayKey } from '../lib/dates';
import { getState, setState, undoable, useAppState } from '../lib/store';
import type { ThemePref } from '../lib/types';
import { useUi } from '../ui';
import { CurrencyList } from './Onboarding';
import { PlanCard } from './PlanCard';

const THEMES: ReadonlyArray<{ value: ThemePref; label: string }> = [
  { value: 'system', label: 'System' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' },
];

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;

const Icon = ({ icon: Glyph }: { icon: LucideIcon }) => <Glyph size={21} strokeWidth={1.7} className="shrink-0 text-accent-ink" aria-hidden />;

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mb-5">
      <h3 className="label mb-2 px-1">{title}</h3>
      <div className="rows rounded-[24px] bg-fill px-4">{children}</div>
    </section>
  );
}

export function SettingsSheet() {
  const state = useAppState();
  const ui = useUi();
  const file = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const currency = currencyOf(state.prefs.currency);
  const demo = hasDemo(state);
  const count = state.transactions.length;

  const download = async (kind: 'json' | 'csv'): Promise<void> => {
    const now = new Date();
    const name = `balance-${dayKey(now)}.${kind}`;
    const result = await saveFile(name, kind === 'json' ? 'application/json' : 'text/csv', kind === 'json' ? toBackup(getState(), now) : toCsv(getState()));
    if (result === 'downloaded') ui.notify(`${name} saved`);
  };

  const restore = async (picked: File): Promise<void> => {
    setError('');
    try {
      const next = fromBackup(await picked.text());
      ui.open({
        type: 'confirm', title: 'Replace everything?', action: 'Replace my data',
        message: `The backup has ${plural(next.transactions.length, 'transaction')}, ${plural(next.bills.length, 'bill')} and ${plural(next.goals.length, 'goal')}. It replaces what is in the app now.`,
        onConfirm: () => {
          const undo = undoable(() => setState(next));
          ui.closeAll();
          ui.notify('Backup restored', { undo });
        },
      });
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'The file could not be read.');
    }
  };

  return (
    <Sheet title="Settings">
      <section className="mb-5">
        <h3 className="label mb-2 px-1">Appearance</h3>
        <Segmented label="Appearance" options={THEMES} value={state.prefs.theme} onChange={(theme) => setPrefs({ theme })} />
      </section>

      <Group title="Your plan">
        <Row icon={<Icon icon={Coins} />} title="Currency" value={`${currency.code} ${currency.symbol === currency.code ? '' : currency.symbol}`} onClick={() => ui.open({ type: 'currency' })} />
        <Row icon={<Icon icon={ScrollText} />} title="View plan" onClick={() => ui.open({ type: 'plan' })} />
        <Row icon={<Icon icon={RefreshCw} />} title="Retake the test" onClick={() => ui.open({ type: 'retake' })} />
      </Group>

      <Group title="Automatic tracking">
        <Row icon={<Icon icon={Smartphone} />} title="Auto-Track setup" detail="Connect your bank alerts with Shortcuts" onClick={() => ui.open({ type: 'guide' })} />
      </Group>

      <Group title="Your data">
        <Row icon={<Icon icon={FileJson} />} title="Export backup" detail="Everything, as a JSON file" onClick={() => void download('json')} />
        <Row icon={<Icon icon={FileDown} />} title="Export spreadsheet" detail={`${plural(count, 'transaction')}, as CSV`} onClick={() => void download('csv')} />
        <Row icon={<Icon icon={FileUp} />} title="Import backup" onClick={() => file.current?.click()} />
        {demo ? (
          <Row icon={<Icon icon={Sparkles} />} title="Remove sample data" detail="Your own entries stay" onClick={() => {
            const undo = undoable(clearDemo);
            ui.notify('Sample data removed', { undo });
          }} />
        ) : (
          <Row icon={<Icon icon={Sparkles} />} title="Load sample data" detail="Six months of history to explore" onClick={() => {
            const undo = undoable(() => loadDemo(new Date()));
            ui.notify('Sample data added', { undo });
          }} />
        )}
      </Group>
      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(event) => {
        const picked = event.target.files?.[0];
        event.target.value = '';
        if (picked) void restore(picked);
      }} />
      {error && <p role="alert" className="-mt-2 mb-5 px-1 text-[14px] text-bad-ink">{error}</p>}

      <div className="rounded-[24px] bg-fill px-4">
        <Row icon={<Trash2 size={21} strokeWidth={1.7} className="text-bad-ink" aria-hidden />} title="Erase everything" tone="bad" chevron={false} onClick={() => ui.open({
          type: 'confirm', title: 'Erase everything?', action: 'Erase everything',
          message: 'All transactions, bills, goals and settings are deleted from this phone. Export a backup first if you might want them back.',
          onConfirm: () => { ui.closeAll(); ui.setTab('home'); resetAll(); },
        })} />
      </div>
      <p className="mt-5 flex items-start gap-2 px-1 text-[13px] text-ink-2">
        <Database size={15} className="mt-px shrink-0" aria-hidden />
        Your data lives only on this phone. Removing the app from your Home Screen deletes it, so export a backup now and then.
      </p>
    </Sheet>
  );
}

export function CurrencySheet() {
  const { currency } = useAppState().prefs;
  return (
    <Sheet title="Currency">
      <p className="mb-3 px-1 text-[14px] text-ink-2">Only the symbol changes. Your amounts are not converted.</p>
      <CurrencyList value={currency} onChange={(code) => setPrefs({ currency: code })} />
    </Sheet>
  );
}

export function PlanSheet() {
  const { profile, prefs, budget, limits, goals } = useAppState();
  return (
    <Sheet title="Your financial plan">
      <PlanCard
        emergencySaved={goals.find((goal) => goal.icon === 'shield')?.saved}
        draft={{
          currency: prefs.currency, incomeSource: profile.incomeSource, income: profile.monthlyIncome, balances: {}, quiz: profile.quiz,
          save: profile.savePerMonth, emergency: profile.emergencyPerMonth, budget, limits,
        }}
      />
    </Sheet>
  );
}

export function RetakeSheet() {
  const ui = useUi();
  const { close } = useSheet();
  const begin = (mode: 'keep' | 'reset'): void => {
    close();
    ui.closeAll();
    ui.setRetake(mode);
  };
  return (
    <Sheet title="Retake the test">
      <div className="space-y-2.5">
        <button type="button" className="press press-soft flex w-full items-center gap-4 rounded-[24px] bg-fill p-4 text-start" onClick={() => begin('keep')}>
          <Icon icon={RefreshCw} />
          <span><span className="block text-[17px] font-semibold">Update my plan</span><span className="block text-[14px] text-ink-2">New budget and limits. Transactions, bills and goals stay.</span></span>
        </button>
        <button type="button" className="press press-soft flex w-full items-center gap-4 rounded-[24px] bg-fill p-4 text-start" onClick={() => begin('reset')}>
          <RotateCcw size={21} strokeWidth={1.7} className="shrink-0 text-bad-ink" aria-hidden />
          <span><span className="block text-[17px] font-semibold">Reset and start over</span><span className="block text-[14px] text-ink-2">Everything is erased once you finish the test. Closing it early changes nothing.</span></span>
        </button>
      </div>
    </Sheet>
  );
}
