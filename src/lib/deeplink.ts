import { categorize, matchCategoryName } from './categories';
import { isCurrency } from './currency';
import {
  cleanMerchant, findDate, fingerprint, normalizeText, parseAlert, parseNumber, splitAlerts,
  type ParseContext, type ParsedAlert,
} from './parser';
import type { TabId } from './types';

/** An alert plus what only a link can say. */
export interface IncomingTx extends ParsedAlert {
  note?: string;
  accountName?: string;
}

export type DeepLink = { kind: 'transactions'; items: IncomingTx[] } | { kind: 'tab'; tab: TabId } | { kind: 'add' };

const TABS: Record<string, TabId> = {
  home: 'home', budget: 'budget', bills: 'bills', worth: 'worth', networth: 'worth', 'net-worth': 'worth', forecast: 'forecast',
};

const truthy = (value: string | null): boolean => value !== null && !/^(?:0|false|no|off)$/i.test(value.trim());

/** Reads ?add_tx=true&amount=150&merchant=Uber&cat=Transport (also: type, date, note, account, cur, id). */
export function transactionFromParams(params: URLSearchParams, context: ParseContext): IncomingTx {
  const now = context.now ?? new Date();
  const get = (...names: string[]): string => {
    for (const name of names) {
      const value = params.get(name)?.trim();
      if (value) return value;
    }
    return '';
  };

  // Wallet hands over text such as "EGP 150.00", so run the amount through the alert parser too.
  const amountText = normalizeText(get('amount', 'amt'));
  const fromText = parseAlert(amountText, { ...context, now });
  const negative = /^\s*[-\u2212(]/.test(amountText);
  const amount = fromText.amount ?? parseNumber(amountText.replace(/^[^\d]+|[^\d]+$/g, ''), context.currency);

  const named = get('cur', 'currency').toUpperCase();
  const currency = isCurrency(named) ? named : fromText.currency;
  const merchant = cleanMerchant(normalizeText(get('merchant', 'name', 'payee')));
  const type = /^(?:income|in|credit|received)$/i.test(get('type')) || /^income$/i.test(get('cat', 'category')) ? 'income' : 'expense';
  const category = matchCategoryName(get('cat', 'category')) ?? categorize(merchant, context.rules);
  const dateText = get('date', 'time');
  const id = get('id');

  const item: IncomingTx = {
    raw: [amountText, merchant].filter(Boolean).join(' · '),
    // Two identical coffees are two purchases. Only an explicit id or timestamp marks a repeat.
    fingerprint: id || /\d:\d/.test(dateText) ? fingerprint(`${id}|${amountText}|${merchant}|${dateText}`) : '',
    status: 'ready',
    type,
    amount,
    currency,
    merchant,
    category,
    date: dateText ? findDate(normalizeText(dateText), now, context.currency === 'USD') : null,
    note: get('note').slice(0, 200) || undefined,
    accountName: get('account', 'card') || undefined,
  };
  if (amount === null) return { ...item, status: 'skipped', reason: 'The link had no usable amount' };
  if (negative) return { ...item, status: 'review', reason: 'The amount was negative. Is this a refund?' };
  if (currency && currency !== context.currency) {
    return { ...item, status: 'review', reason: `In ${currency}. Enter what it cost in ${context.currency}` };
  }
  return item;
}

/** Everything the app accepts as text: alerts, inbox files, and Balance links, in any mix. */
export function parseIncoming(text: string, context: ParseContext): IncomingTx[] {
  return splitAlerts(text, context.currency).map((alert) => {
    const query = alert.match(/(?:^|[?&\s])(add_tx=\S*[\s\S]*)$/i)?.[1];
    return query ? transactionFromParams(new URLSearchParams(query), context) : parseAlert(alert, context);
  });
}

export function parseDeepLink(search: string, context: ParseContext): DeepLink | null {
  const params = new URLSearchParams(search);
  if (truthy(params.get('add_tx'))) return { kind: 'transactions', items: [transactionFromParams(params, context)] };
  const text = params.get('sms') ?? params.get('text') ?? params.get('alert');
  if (text?.trim()) return { kind: 'transactions', items: parseIncoming(text, context) };
  if (params.get('action') === 'add') return { kind: 'add' };
  const tab = TABS[params.get('tab')?.toLowerCase() ?? ''];
  return tab ? { kind: 'tab', tab } : null;
}
