import { Check, ClipboardPaste, FileText, ShieldCheck, Smartphone } from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { CategoryTile } from '../components/icons';
import { Sheet, useSheet } from '../components/Sheet';
import { AmountInput, CopyBox, Row, Segmented, Select, useMoney } from '../components/ui';
import { addTransactions, type NewTransaction } from '../lib/actions';
import { CATEGORIES, categoryOf } from '../lib/categories';
import { formatMoney } from '../lib/currency';
import { relativeDay } from '../lib/dates';
import { parseIncoming, type IncomingTx } from '../lib/deeplink';
import { copyText, haptic, isStandalone } from '../lib/platform';
import { getState, undoable, useAppState } from '../lib/store';
import type { CategoryId, TxSource } from '../lib/types';
import { useUi } from '../ui';

export const isKnown = (item: IncomingTx): boolean =>
  item.fingerprint !== '' && getState().transactions.some((tx) => tx.fingerprint === item.fingerprint);

export function toTransaction(item: IncomingTx, source: TxSource, now: Date): NewTransaction {
  const { accounts, prefs } = getState();
  const wanted = item.accountName?.toLowerCase();
  const account = wanted ? accounts.find(({ name, type }) => name.toLowerCase() === wanted || type === wanted) : undefined;
  return {
    type: item.type, amount: item.amount!, merchant: item.merchant, category: item.category, date: item.date ?? now.toISOString(), source,
    accountId: account?.id ?? prefs.defaultAccountId, note: item.note, fingerprint: item.fingerprint || undefined,
  };
}

const SAMPLE = {
  EGP: 'You spent 250.00 EGP at Carrefour\nPurchase of EGP 85.50 at Uber. Available balance EGP 9,214.50\nتم خصم ١٢٠ جنيه من بطاقتك عند طلبات',
  other: (code: string): string => `You spent 25.00 ${code} at Starbucks\nPurchase of ${code} 12.50 at Uber. Available balance ${code} 914.50`,
};

type Edit = { include?: boolean; amount?: number; category?: CategoryId };

export function AutoTrackSheet({ items: given }: { items?: IncomingTx[] }) {
  const state = useAppState();
  const ui = useUi();
  const money = useMoney();
  const { close } = useSheet();
  const [text, setText] = useState('');
  const [message, setMessage] = useState('');
  const [edits, setEdits] = useState<Record<number, Edit>>({});
  const box = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const { currency } = state.prefs;

  const items = useMemo(() => {
    const parsed = text.trim() ? parseIncoming(text, { currency, rules: state.merchantRules }) : (given ?? []);
    const seen = new Set<string>();
    return parsed.map((item) => {
      const known = isKnown(item);
      const repeated = item.fingerprint !== '' && seen.has(item.fingerprint);
      seen.add(item.fingerprint);
      return { ...item, known, repeated };
    });
  }, [text, given, currency, state.merchantRules]);

  const rows = items.map((item, index) => {
    const edit = edits[index] ?? {};
    const foreign = item.status === 'review' && item.currency !== null && item.currency !== currency;
    const amount = edit.amount ?? (foreign ? 0 : (item.amount ?? 0));
    const usable = item.status !== 'skipped' && !item.known;
    const include = usable && amount > 0 && (edit.include ?? (foreign ? amount > 0 : item.status === 'ready' && !item.repeated));
    return { item, index, amount, foreign, usable, include, category: edit.category ?? item.category, taught: edit.category !== undefined };
  });
  const chosen = rows.filter((row) => row.include);
  const change = (index: number, edit: Edit): void => setEdits((current) => ({ ...current, [index]: { ...current[index], ...edit } }));
  const load = (next: string): void => {
    setText(next);
    setEdits({});
    setMessage('');
  };

  const paste = async (): Promise<void> => {
    try {
      const copied = await navigator.clipboard.readText();
      if (copied.trim()) load(copied);
      else setMessage('Your clipboard is empty. Copy a bank alert first.');
    } catch {
      setMessage('Paste was not allowed. Touch and hold the box, then choose Paste.');
      box.current?.focus();
    }
  };

  const log = (): void => {
    const now = new Date();
    haptic();
    const undo = undoable(() => {
      for (const teach of [false, true]) {
        const batch = chosen.filter((row) => row.taught === teach);
        if (batch.length) addTransactions(batch.map(({ item, amount, category }) => toTransaction({ ...item, amount, category }, given && !text ? 'shortcut' : 'alert', now)), { teach });
      }
    });
    close();
    ui.notify(chosen.length === 1 ? `${chosen[0]!.item.merchant || 'Transaction'}, ${money(chosen[0]!.amount)} logged` : `${chosen.length} transactions logged`, { undo });
  };

  return (
    <Sheet
      title="Auto-Track"
      footer={rows.length > 0 && (
        <button type="button" className="press btn btn-primary num w-full" disabled={!chosen.length} onClick={log}>
          {chosen.length === 0 ? (rows.some((row) => row.usable && row.foreign) ? 'Enter an amount to log it' : 'Nothing to log') : chosen.length === 1 ? 'Log 1 transaction' : `Log ${chosen.length} transactions`}
        </button>
      )}
    >
      <textarea ref={box} rows={rows.length ? 3 : 5} aria-label="Bank or wallet alerts" placeholder="Paste a bank SMS, a wallet alert, or many at once"
        className="field block resize-none py-3.5 !text-[16px] leading-snug" value={text} onChange={(event) => load(event.target.value)} dir="auto" />
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        <button type="button" className={`press btn btn-small !min-h-[48px] ${rows.length ? 'btn-quiet' : 'btn-primary'}`} onClick={paste}><ClipboardPaste size={18} aria-hidden />Paste</button>
        <button type="button" className="press btn btn-quiet btn-small !min-h-[48px]" onClick={() => file.current?.click()}><FileText size={18} aria-hidden />Inbox file</button>
      </div>
      <input ref={file} type="file" accept=".txt,.csv,text/plain" hidden
        onChange={async (event) => {
          const picked = event.target.files?.[0];
          event.target.value = '';
          if (!picked) return;
          if (picked.size > 1_000_000) setMessage('That file is too large to be an alert inbox.');
          else load(await picked.text());
        }} />
      {message && <p role="status" className="mt-3 text-[14px] text-warn-ink">{message}</p>}

      {rows.length > 0 ? (
        <ul className="rows mt-3">
          {rows.map(({ item, index, amount, foreign, usable, include, category }) => (
            <li key={index} className="py-3">
              <div className={`flex items-center gap-3 ${usable ? '' : 'opacity-60'}`}>
                <CategoryTile category={category} type={item.type} size={40} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-left text-[16px] font-medium" dir="auto">{item.merchant || (item.type === 'income' ? 'Income' : item.amount ? categoryOf(category).label : 'Unread message')}</p>
                  <p className="num truncate text-[13px] text-ink-2">
                    {item.known ? 'Already logged' : item.reason ?? (item.repeated ? 'Possible duplicate' : item.date ? relativeDay(new Date(item.date), new Date()) : 'Now')}
                  </p>
                </div>
                {item.amount !== null && (
                  <span className={`num text-[16px] font-semibold ${item.type === 'income' ? 'text-good-ink' : ''}`}>
                    {foreign ? formatMoney(item.amount, item.currency!) : money(item.type === 'income' ? amount : -amount, { sign: true })}
                  </span>
                )}
                {usable && (
                  <button type="button" role="checkbox" aria-checked={include} aria-label={`Include ${item.merchant || 'transaction'}`} disabled={!(amount > 0)}
                    className="press -me-2 grid size-11 shrink-0 place-items-center disabled:opacity-40" onClick={() => { haptic(); change(index, { include: !include }); }}>
                    <span className={`grid size-6 place-items-center rounded-full border-2 ${include ? 'border-accent bg-accent text-white' : 'border-ink-3'}`}>{include && <Check size={14} strokeWidth={3.2} aria-hidden />}</span>
                  </button>
                )}
              </div>
              {usable && (foreign || item.type === 'expense') && (
                <div className={`mt-2.5 grid gap-2 ps-[52px] ${foreign ? 'grid-cols-2' : ''}`}>
                  {foreign && <AmountInput aria-label={`Amount in ${currency}`} value={amount} onChange={(value) => change(index, { amount: value, include: value > 0 })} />}
                  {item.type === 'expense' && (
                    <Select aria-label="Category" className={foreign ? '!text-[16px]' : '!min-h-[44px] !rounded-[16px] !text-[16px]'} value={category} onChange={(event) => change(index, { category: event.target.value as CategoryId })}>
                      {CATEGORIES.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
                    </Select>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <div className="mt-5 space-y-3">
          <div className="rows rounded-[24px] bg-fill px-4">
            <Row title="Log purchases automatically" detail="Set up an iPhone automation once" icon={<Smartphone size={22} strokeWidth={1.7} className="text-accent-ink" aria-hidden />} onClick={() => ui.open({ type: 'guide' })} />
            <Row title="Try an example" detail="See how alerts are read" icon={<FileText size={22} strokeWidth={1.7} className="text-accent-ink" aria-hidden />}
              onClick={() => load(currency === 'EGP' ? SAMPLE.EGP : SAMPLE.other(currency))} />
          </div>
          <p className="flex items-center justify-center gap-1.5 text-[13px] text-ink-2"><ShieldCheck size={15} aria-hidden />Alerts are read on this phone and never sent anywhere</p>
        </div>
      )}
    </Sheet>
  );
}

/** A link landed in Safari, which cannot reach the Home Screen app's data. */
export function CapturedSheet({ items, link }: { items: IncomingTx[]; link: string }) {
  const { currency } = useAppState().prefs;
  const [copied, setCopied] = useState<boolean | null>(null);
  const item = items[0];
  return (
    <Sheet title="Opened in Safari">
      {item && (
        <div className="flex items-center gap-3 rounded-[24px] bg-fill p-3.5">
          <CategoryTile category={item.category} type={item.type} />
          <span className="min-w-0 flex-1 truncate text-left text-[17px] font-medium" dir="auto">{item.merchant || 'Transaction'}</span>
          {item.amount !== null && <span className="num text-[17px] font-semibold">{formatMoney(item.amount, item.currency ?? currency)}</span>}
        </div>
      )}
      <p className="my-4 text-[15px] text-ink-2">iPhone keeps Safari and the Home Screen app apart, so this is not saved yet. Copy it, open Balance from your Home Screen, then tap the scan button and Paste.</p>
      <button type="button" className="press btn btn-primary w-full" onClick={async () => setCopied(await copyText(link))}>{copied ? <><Check size={19} aria-hidden />Copied. Now open Balance</> : 'Copy for the Home Screen app'}</button>
      {copied === false && <div className="mt-3"><CopyBox text={link} label="transaction" /></div>}
      <p className="mt-4 text-center text-[13px] text-ink-2">To skip this step every time, use the inbox file described in Settings under Auto-Track setup.</p>
    </Sheet>
  );
}

const WAYS = [
  { value: 'inbox', label: 'Automatic inbox' },
  { value: 'link', label: 'Open a link' },
] as const;

export function GuideSheet() {
  const [way, setWay] = useState<'inbox' | 'link'>('inbox');
  const base = `${location.origin}${location.pathname}`;
  const query = '?add_tx=true&amount=150&merchant=Uber&cat=Transport';
  return (
    <Sheet title="Auto-Track setup">
      <Segmented label="Method" options={WAYS} value={way} onChange={setWay} />
      {way === 'inbox' ? (
        <>
          <p className="my-4 text-[15px] text-ink-2">Your iPhone writes every alert to a small file in the background. Balance reads the file when you want. This is the most reliable way to reach the Home Screen app.</p>
          <ol className="space-y-5">
            <Step number={1} title="Choose what starts it">
              <p>Open <b>Shortcuts</b>, tap <b>Automation</b>, then <b>+</b>. Pick one:</p>
              <ul className="mt-2 space-y-2">
                <li><b>Bank or wallet app, iOS 27.</b> Choose the trigger for receiving a notification, pick the app, and add a filter such as “EGP” or “spent”.</li>
                <li><b>Bank SMS.</b> Choose <b>Message</b> and set Message Contains to a word every alert has, such as “EGP”.</li>
                <li><b>Apple Pay.</b> Choose <b>Wallet</b> (named Transaction on iOS 17 and 18) and tick your cards.</li>
              </ul>
            </Step>
            <Step number={2} title="Let it run by itself">
              <p>Choose <b>Run Immediately</b>. On iOS 27, turn <b>Confirm Before Run</b> off instead.</p>
            </Step>
            <Step number={3} title="Write the alert to a file">
              <p>Add the action <b>Append to Text File</b> and name the file:</p>
              <div className="my-2"><CopyBox text="balance-inbox.txt" label="file name" /></div>
              <p>For the text, insert <b>Shortcut Input</b>, a space, then <b>Current Date</b>. For Apple Pay, insert <b>Amount</b>, the word “at”, <b>Merchant</b>, then <b>Current Date</b>.</p>
              <p className="mt-2">Tap Current Date and set its format to <b>ISO 8601</b> with the time included. That is how two equal purchases stay two.</p>
            </Step>
            <Step number={4} title="Read it in Balance">
              <p>Tap the scan button at the top of the app, then <b>Inbox file</b>, and pick it in iCloud Drive, Shortcuts folder. Alerts you already logged are skipped, so you never need to empty the file.</p>
            </Step>
          </ol>
        </>
      ) : (
        <>
          <p className="my-4 text-[15px] text-ink-2">A link logs one purchase the moment it opens. Add the action <b className="text-ink">Open URLs</b> to a shortcut and replace the values with Amount and Merchant. Pass the merchant through <b className="text-ink">URL Encode</b> first, so spaces and symbols survive.</p>
          <CopyBox text={`${base}${query}`} label="link" />
          <div className="mt-4 rounded-[20px] bg-warn/15 p-4 text-[14px]">
            <p><b>These links open in Safari.</b> iPhone keeps Safari’s data apart from the Home Screen app, so {isStandalone() ? 'purchases logged this way will not show up here' : 'use this only if you use Balance as a Safari tab'}.</p>
          </div>
          <h3 className="mt-6 mb-1.5 text-[16px] font-semibold">Worth a try: webapp links</h3>
          <p className="mb-2.5 text-[14px] text-ink-2">People report that some iOS versions open the installed app when a link starts with webapp. Apple does not document this, so test it with a small amount first.</p>
          <CopyBox text={`${base.replace(/^https?:/, 'webapp:')}${query}`} label="webapp link" />
          <h3 className="mt-6 mb-2 text-[16px] font-semibold">What a link can carry</h3>
          <dl className="rows rounded-[20px] bg-fill px-4 text-[14px]">
            {[
              ['amount', '150 or EGP 1,250.00'], ['merchant', 'Where you paid'], ['cat', 'Transport, Food, Shopping. Guessed if missing'], ['type', 'income for money in'],
              ['date', '2026-12-26T14:30'], ['account', 'Card, Cash or Wallet'], ['id', 'Any unique value, to block repeats'], ['text', 'A whole alert, instead of everything above'],
            ].map(([name, detail]) => (
              <div key={name} className="flex gap-3 py-2.5"><dt className="w-[74px] shrink-0 font-semibold">{name}</dt><dd className="text-ink-2">{detail}</dd></div>
            ))}
          </dl>
        </>
      )}
    </Sheet>
  );
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-3.5">
      <span className="num grid size-8 shrink-0 place-items-center rounded-full bg-accent-soft text-[15px] font-semibold text-accent-ink" aria-hidden>{number}</span>
      <div className="min-w-0 flex-1 text-[15px] text-ink-2 [&_b]:font-semibold [&_b]:text-ink">
        <h3 className="mb-1 pt-1 text-[16px] font-semibold text-ink">{title}</h3>
        {children}
      </div>
    </li>
  );
}
