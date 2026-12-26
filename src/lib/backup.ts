import { categoryOf } from './categories';
import { dayKey } from './dates';
import { readState } from './state';
import type { AppState } from './types';

export const toBackup = (state: AppState, now: Date): string =>
  JSON.stringify({ app: 'balance', exportedAt: now.toISOString(), state }, null, 2);

/** Throws an Error with a message that is fit to show. */
export function fromBackup(text: string): AppState {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('That file is not a Balance backup. Choose the .json file you exported.');
  }
  const wrapper = data as { app?: unknown; state?: { version?: unknown } } | null;
  if (wrapper?.app !== 'balance' || typeof wrapper.state !== 'object' || wrapper.state === null) {
    throw new Error('That file is not a Balance backup. Choose the .json file you exported.');
  }
  if (wrapper.state.version !== 1) throw new Error('This backup comes from a newer version. Update the app, then try again.');
  return { ...readState(wrapper.state), onboarded: true };
}

/** Quotes a value, and stops spreadsheets from running text that looks like a formula. */
function cell(value: string | number): string {
  if (typeof value === 'number') return String(value);
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function toCsv(state: AppState): string {
  const accounts = new Map(state.accounts.map((account) => [account.id, account.name]));
  const rows = [...state.transactions]
    .sort((a, b) => b.date.localeCompare(a.date))
    .map((tx) => {
      const date = new Date(tx.date);
      return [
        dayKey(date), date.toTimeString().slice(0, 5), tx.type, tx.amount, state.prefs.currency, tx.merchant,
        tx.type === 'income' ? 'Income' : categoryOf(tx.category).label, accounts.get(tx.accountId ?? '') ?? '', tx.note ?? '', tx.source,
      ].map(cell).join(',');
    });
  // The byte-order mark makes Excel and Numbers read Arabic names correctly.
  return `\ufeff${['Date,Time,Type,Amount,Currency,Merchant,Category,Account,Note,Source', ...rows].join('\r\n')}\r\n`;
}

/** iPhone gets the share sheet (Save to Files, AirDrop...). Computers get a download. */
export async function saveFile(name: string, type: string, content: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([content], name, { type });
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'shared';
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return 'cancelled';
    }
  }
  const url = URL.createObjectURL(file);
  const link = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'downloaded';
}
