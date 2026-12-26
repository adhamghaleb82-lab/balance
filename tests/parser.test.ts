import { describe, expect, it } from 'vitest';
import { parseDeepLink, parseIncoming } from '../src/lib/deeplink';
import { findDate, normalizeText, parseAlert, parseNumber, splitAlerts } from '../src/lib/parser';

const now = new Date(2026, 11, 26, 18, 0);
const egp = { currency: 'EGP', now };
const usd = { currency: 'USD', now };

describe('bank and wallet alerts', () => {
  const cases: Array<[string, string, Partial<ReturnType<typeof parseAlert>>, typeof egp?]> = [
    ['the EGP example from the brief', 'You spent 250.00 EGP at Carrefour Maadi', { amount: 250, merchant: 'Carrefour Maadi', category: 'groceries', type: 'expense', status: 'ready' }],
    ['the USD example from the brief', 'Purchase of $12.50 at Starbucks', { amount: 12.5, merchant: 'Starbucks', category: 'food', currency: 'USD' }, usd],
    ['ignores the balance after the purchase', 'Purchase EGP 1,250.75 at AMAZON EG on 25/12/2026 14:35. Available balance EGP 10,400.00', { amount: 1250.75, merchant: 'Amazon', category: 'shopping' }],
    ['ignores the balance before the purchase', 'Your available balance is EGP 9,000 after purchase of EGP 340 at KFC', { amount: 340, merchant: 'KFC', category: 'food' }],
    ['card number is not an amount', 'Your card **1234 was charged EGP 89.99 at NETFLIX.COM', { amount: 89.99, merchant: 'Netflix', category: 'subscriptions' }],
    ['from your card ... at merchant', 'EGP 75 was deducted from your card ending 4821 at UBER *TRIP on 26-12-26', { amount: 75, merchant: 'Uber', category: 'transport' }],
    ['the time is not a merchant', 'Debit alert at 14:35: EGP 60 at Costa Coffee', { amount: 60, merchant: 'Costa Coffee', category: 'food' }],
    ['credit card is still an expense', 'Your credit card was used for EGP 500 at IKEA', { amount: 500, type: 'expense', merchant: 'IKEA', category: 'shopping' }],
    ['money received', 'You have received EGP 1,500.00 from Ahmed Ali via InstaPay', { amount: 1500, type: 'income', merchant: 'Ahmed Ali' }],
    ['salary credited', 'Your account has been credited with EGP 18,000.00 on 01/12/2026', { amount: 18000, type: 'income' }],
    ['refund', 'Refund of EGP 120 from Noon', { amount: 120, type: 'income', merchant: 'Noon' }],
    ['money sent', 'You sent 200 EGP to Mona Samir', { amount: 200, type: 'expense', merchant: 'Mona Samir' }],
    ['Wallet amount at merchant', 'EGP 150.00 at Uber', { amount: 150, merchant: 'Uber' }],
    ['pipe format', '150 | Uber | Transport', { amount: 150, merchant: 'Uber', category: 'transport' }],
    ['E£ symbol', 'E£45.5 at Metro', { amount: 45.5, currency: 'EGP', category: 'transport' }],
    ['Arabic purchase', 'تم خصم ٢٥٠٫٥٠ جنيه من بطاقتك عند كارفور بتاريخ 25/12/2026 الرصيد المتاح ٩٠٠٠ جنيه', { amount: 250.5, currency: 'EGP', type: 'expense', merchant: 'كارفور', category: 'groceries' }],
    ['Arabic deposit', 'تم إيداع مبلغ 5000 جنيه في حسابك', { amount: 5000, type: 'income' }],
    ['ATM withdrawal', 'Cash withdrawal EGP 1000 from ATM', { amount: 1000, type: 'expense' }],
    ['euro format', 'You paid 1.250,50 € at Zara', { amount: 1250.5, currency: 'EUR', merchant: 'Zara' }, { ...egp, currency: 'EUR' }],
    ['three-decimal currency', 'KWD 12.500 spent at Lulu', { amount: 12.5, currency: 'KWD', category: 'groceries' }, { ...egp, currency: 'KWD' }],
  ];
  it.each(cases)('%s', (_name, text, expected, context = egp) => {
    expect(parseAlert(text, context)).toMatchObject(expected);
  });

  it('skips codes, declines and text without money', () => {
    expect(parseAlert('Your OTP is 482913 for EGP 500 at Noon. Do not share it.', egp).status).toBe('skipped');
    expect(parseAlert('Transaction of EGP 500 at Noon was declined', egp).status).toBe('skipped');
    expect(parseAlert('تم رفض عملية شراء بمبلغ 500 جنيه', egp).status).toBe('skipped');
    expect(parseAlert('Happy holidays from your bank!', egp)).toMatchObject({ status: 'skipped', amount: null });
  });

  it('asks before logging another currency or a reminder', () => {
    expect(parseAlert('Purchase of $12.50 at Steam', egp)).toMatchObject({ status: 'review', currency: 'USD', amount: 12.5 });
    expect(parseAlert('Your payment of EGP 300 is due on 28/12', egp).status).toBe('review');
  });

  it('reads "$" as the app currency when that is a dollar', () => {
    expect(parseAlert('You spent $20 at Tim Hortons', { currency: 'CAD', now }).currency).toBe('CAD');
  });

  it("prefers the user's own category", () => {
    expect(parseAlert('You spent 40 EGP at Uber', { ...egp, rules: { uber: 'food' } }).category).toBe('food');
  });
});

describe('numbers and dates', () => {
  it('reads every common number format', () => {
    expect(parseNumber('1,250')).toBe(1250);
    expect(parseNumber('1,250,000.75')).toBe(1250000.75);
    expect(parseNumber('1250,5')).toBe(1250.5);
    expect(parseNumber('0,500', 'KWD')).toBe(0.5);
    expect(parseNumber('0')).toBeNull();
    expect(normalizeText('١٢٣\u200f')).toBe('123');
  });

  it('reads dates without inventing them', () => {
    const local = (iso: string | null) => (iso ? new Date(iso).toString().slice(4, 21) : null);
    expect(local(findDate('on 25/12/2026 14:35', now))).toBe('Dec 25 2026 14:35');
    expect(local(findDate('on 25-DEC-26 at 2:05 PM', now))).toBe('Dec 25 2026 14:05');
    expect(local(findDate('Dec 24, 2026', now))).toBe('Dec 24 2026 12:00');
    expect(local(findDate('12/24/2026', now))).toBe('Dec 24 2026 12:00');
    expect(findDate('2026-12-25T10:00:00+02:00', now)).toBe('2026-12-25T08:00:00.000Z');
    expect(findDate('at Uber', now)).toBeNull();
    expect(findDate('31/02/2026', now)).toBeNull();
    expect(findDate('01/01/2031', now)).toBeNull();
  });
});

describe('inbox files', () => {
  it('splits one alert per line', () => {
    expect(splitAlerts('EGP 150 at Uber\nEGP 90 at KFC\nEGP 20 at Metro', 'EGP')).toHaveLength(3);
  });
  it('keeps a multi-line message whole', () => {
    expect(splitAlerts('Purchase EGP 250\nAt: Carrefour\nAvailable balance EGP 1000', 'EGP')).toHaveLength(1);
  });
  it('mixes alerts, balances and links', () => {
    const items = parseIncoming(
      'You spent EGP 150 at Uber\nAvailable balance EGP 900\nhttps://x.github.io/app/?add_tx=true&amount=75&merchant=KFC&cat=Food\n\nEGP 20 at Metro',
      egp,
    );
    expect(items.map((item) => [item.amount, item.merchant, item.category])).toEqual([
      [150, 'Uber', 'transport'], [75, 'KFC', 'food'], [20, 'Metro', 'transport'],
    ]);
  });
});

describe('deep links', () => {
  const only = (search: string, context = egp) => {
    const link = parseDeepLink(search, context);
    if (link?.kind !== 'transactions') throw new Error('expected a transaction');
    return link.items[0]!;
  };
  it('reads the example from the brief', () => {
    expect(only('?add_tx=true&amount=150&merchant=Uber&cat=Transport')).toMatchObject({
      status: 'ready', amount: 150, merchant: 'Uber', category: 'transport', type: 'expense',
    });
  });
  it('accepts what Wallet sends', () => {
    expect(only('?add_tx=true&amount=EGP%201,250.00&merchant=TALABAT')).toMatchObject({ amount: 1250, category: 'food', status: 'ready' });
    expect(only('?add_tx=1&amount=%D9%A1%D9%A5%D9%A0&merchant=Uber')).toMatchObject({ amount: 150 });
  });
  it('holds back anything unclear', () => {
    expect(only('?add_tx=true&merchant=Uber').status).toBe('skipped');
    expect(only('?add_tx=true&amount=abc').status).toBe('skipped');
    expect(only('?add_tx=true&amount=$12&merchant=Steam').status).toBe('review');
    expect(only('?add_tx=true&amount=-50&merchant=Noon').status).toBe('review');
  });
  it('treats two identical purchases as two, but a repeated id as one', () => {
    expect(only('?add_tx=true&amount=30&merchant=Costa').fingerprint).toBe('');
    expect(only('?add_tx=true&amount=30&merchant=Costa&id=7').fingerprint).not.toBe('');
  });
  it('handles income, text, tabs and nothing', () => {
    expect(only('?add_tx=true&amount=500&type=income').type).toBe('income');
    expect(only(`?text=${encodeURIComponent('You spent 250.00 EGP at Zara')}`)).toMatchObject({ amount: 250, merchant: 'Zara' });
    expect(parseDeepLink('?tab=bills', egp)).toEqual({ kind: 'tab', tab: 'bills' });
    expect(parseDeepLink('?action=add', egp)).toEqual({ kind: 'add' });
    expect(parseDeepLink('?add_tx=false&amount=5', egp)).toBeNull();
    expect(parseDeepLink('', egp)).toBeNull();
  });
});
