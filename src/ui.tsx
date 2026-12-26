import { createContext, use, useCallback, useMemo, useRef, useState, type ReactNode } from 'react';
import type { IncomingTx } from './lib/deeplink';
import type { Account, Bill, CategoryId, Goal, TabId, Timeframe, Transaction } from './lib/types';

export interface TxDraft extends Partial<Transaction> {
  /** Shown above the amount, for example "In USD. Enter what it cost in EGP". */
  hint?: string;
}

export type SheetSpec =
  | { type: 'transaction'; tx?: Transaction; draft?: TxDraft }
  | { type: 'transactions'; category?: CategoryId; timeframe?: Timeframe }
  | { type: 'autotrack'; items?: IncomingTx[] }
  | { type: 'captured'; items: IncomingTx[]; link: string }
  | { type: 'guide' }
  | { type: 'settings' }
  | { type: 'currency' }
  | { type: 'plan' }
  | { type: 'retake' }
  | { type: 'budget' }
  | { type: 'limit'; category: CategoryId }
  | { type: 'bill'; bill?: Bill }
  | { type: 'account'; account?: Account }
  | { type: 'goal'; goal?: Goal }
  | { type: 'contribute'; goalId: string }
  | { type: 'confirm'; title: string; message: string; action: string; onConfirm: () => void };

export interface OpenSheet {
  id: number;
  spec: SheetSpec;
  state: 'open' | 'closed';
}

export interface Toast {
  id: number;
  text: string;
  state: 'open' | 'closed';
  undo?: () => boolean;
  tone: 'good' | 'info' | 'bad';
}

interface Ui {
  tab: TabId;
  setTab: (tab: TabId) => void;
  sheets: OpenSheet[];
  open: (spec: SheetSpec) => void;
  close: (id?: number) => void;
  closeAll: () => void;
  toast: Toast | null;
  notify: (text: string, options?: { undo?: () => boolean; tone?: Toast['tone'] }) => void;
  dismissToast: () => void;
  /** Set while the plan wizard runs over the app. */
  retake: 'keep' | 'reset' | null;
  setRetake: (mode: 'keep' | 'reset' | null) => void;
}

const UiContext = createContext<Ui | null>(null);

export function useUi(): Ui {
  const ui = use(UiContext);
  if (!ui) throw new Error('useUi must be used inside UiProvider');
  return ui;
}

const EXIT = 300;

export function UiProvider({ children }: { children: ReactNode }) {
  const [tab, setTab] = useState<TabId>('home');
  const [sheets, setSheets] = useState<OpenSheet[]>([]);
  const [toast, setToast] = useState<Toast | null>(null);
  const [retake, setRetake] = useState<'keep' | 'reset' | null>(null);
  const nextId = useRef(1);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  const dismissToast = useCallback(() => {
    clearTimeout(toastTimer.current);
    setToast((current) => (current ? { ...current, state: 'closed' } : null));
    toastTimer.current = setTimeout(() => setToast(null), 220);
  }, []);

  const open = useCallback(
    (spec: SheetSpec) => {
      const id = nextId.current++;
      setSheets((current) => [...current, { id, spec, state: 'open' }]);
      // A lingering toast would sit on top of the new sheet's Close button.
      dismissToast();
    },
    [dismissToast],
  );

  const close = useCallback((id?: number) => {
    setSheets((current) => {
      const target = id ?? current.findLast((sheet) => sheet.state === 'open')?.id;
      return current.map((sheet) => (sheet.id === target ? { ...sheet, state: 'closed' } : sheet));
    });
    setTimeout(() => setSheets((current) => current.filter((sheet) => sheet.state === 'open')), EXIT);
  }, []);

  const closeAll = useCallback(() => {
    setSheets((current) => current.map((sheet) => ({ ...sheet, state: 'closed' })));
    setTimeout(() => setSheets((current) => current.filter((sheet) => sheet.state === 'open')), EXIT);
  }, []);

  const notify = useCallback<Ui['notify']>(
    (text, { undo, tone = 'good' } = {}) => {
      clearTimeout(toastTimer.current);
      setToast({ id: nextId.current++, text, undo, tone, state: 'open' });
      toastTimer.current = setTimeout(dismissToast, undo ? 5500 : Math.max(2600, text.length * 65));
    },
    [dismissToast],
  );

  const value = useMemo<Ui>(
    () => ({ tab, setTab, sheets, open, close, closeAll, toast, notify, dismissToast, retake, setRetake }),
    [tab, sheets, open, close, closeAll, toast, notify, dismissToast, retake],
  );
  return <UiContext value={value}>{children}</UiContext>;
}
