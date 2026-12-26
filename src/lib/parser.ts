import { categorize } from './categories';
import type { CategoryId, TxType } from './types';

export interface ParsedAlert {
  raw: string;
  fingerprint: string;
  /** ready: safe to log. review: a human should look. skipped: not a transaction. */
  status: 'ready' | 'review' | 'skipped';
  reason?: string;
  type: TxType;
  amount: number | null;
  /** ISO code found in the message, or null when it named none. */
  currency: string | null;
  merchant: string;
  category: CategoryId;
  /** ISO timestamp found in the message, or null. */
  date: string | null;
}

export interface ParseContext {
  /** The app's currency. Settles ambiguous symbols such as "$". */
  currency: string;
  rules?: Record<string, CategoryId>;
  now?: Date;
}

/* ------------------------------------------------------------------ text */

/** Arabic digits to 0-9, invisible direction marks removed, odd spaces flattened. */
export function normalizeText(text: string): string {
  return text
    .replace(/[\u0660-\u0669]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/[\u06f0-\u06f9]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/(\d)\u066b(?=\d)/g, '$1.')
    .replace(/(\d)\u066c(?=\d)/g, '$1,')
    .replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '')
    .replace(/(\d)[\u00a0\u202f](?=\d{3}(?!\d))/g, '$1')
    .replace(/[\u00a0\u202f\t]/g, ' ')
    .replace(/\r\n?/g, '\n')
    .trim();
}

/** Small, stable, non-cryptographic hash (cyrb53). Used only to spot repeats. */
export function fingerprint(text: string): string {
  const input = normalizeText(text).toLowerCase().replace(/\s+/g, ' ');
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

/* --------------------------------------------------------------- amounts */

/** Each written form and the currencies it can mean, most likely first. */
const CURRENCY_FORMS: ReadonlyArray<readonly [string, readonly string[]]> = [
  ['EGP', ['EGP']], ['E£', ['EGP']], ['L\\.E\\.?', ['EGP']], ['LE', ['EGP']], ['ج\\.م\\.?', ['EGP']], ['جنيها?ً?(?:\\s+مصري)?', ['EGP']],
  ['USD', ['USD']], ['US\\$', ['USD']], ['CA\\$', ['CAD']], ['C\\$', ['CAD']], ['A\\$', ['AUD']], ['NZ\\$', ['NZD']], ['S\\$', ['SGD']],
  ['HK\\$', ['HKD']], ['MX\\$', ['MXN']], ['R\\$', ['BRL']],
  ['EUR', ['EUR']], ['€', ['EUR']], ['GBP', ['GBP']],
  ['SAR', ['SAR']], ['SR', ['SAR']], ['ر\\.س\\.?', ['SAR']], ['ريال', ['SAR', 'QAR', 'OMR']], ['﷼', ['SAR', 'QAR', 'OMR']],
  ['AED', ['AED']], ['Dhs?\\.?', ['AED', 'MAD']], ['د\\.إ\\.?', ['AED']], ['درهم', ['AED', 'MAD']],
  ['KWD', ['KWD']], ['KD', ['KWD']], ['د\\.ك\\.?', ['KWD']], ['دينار', ['KWD', 'BHD', 'JOD', 'TND']],
  ['QAR', ['QAR']], ['QR', ['QAR']], ['ر\\.ق\\.?', ['QAR']], ['BHD', ['BHD']], ['BD', ['BHD']], ['OMR', ['OMR']], ['JOD', ['JOD']], ['JD', ['JOD']],
  ['MAD', ['MAD']], ['TND', ['TND']], ['DT', ['TND']], ['TRY', ['TRY']], ['TL', ['TRY']], ['₺', ['TRY']],
  ['INR', ['INR']], ['₹', ['INR']], ['Rs\\.?', ['INR', 'PKR']], ['PKR', ['PKR']],
  ['CAD', ['CAD']], ['AUD', ['AUD']], ['NZD', ['NZD']], ['SGD', ['SGD']], ['HKD', ['HKD']], ['MXN', ['MXN']], ['BRL', ['BRL']],
  ['CHF', ['CHF']], ['SEK', ['SEK']], ['NOK', ['NOK']], ['DKK', ['DKK']], ['PLN', ['PLN']], ['zł', ['PLN']],
  ['JPY', ['JPY']], ['CNY', ['CNY']], ['RMB', ['CNY']], ['CN¥', ['CNY']], ['¥', ['JPY', 'CNY']], ['KRW', ['KRW']], ['₩', ['KRW']],
  ['ZAR', ['ZAR']], ['NGN', ['NGN']], ['₦', ['NGN']], ['KES', ['KES']], ['KSh', ['KES']],
  ['\\$', ['USD', 'CAD', 'AUD', 'NZD', 'SGD', 'HKD', 'MXN']], ['£', ['GBP', 'EGP']],
];

const FORM = CURRENCY_FORMS.map(([form]) => form).join('|');
const NUMBER = String.raw`(?:\d{1,3}(?:[,.'’]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,3})?)`;
// \b does not understand Arabic letters or symbols, so edges are spelled out.
const EDGE_BEFORE = String.raw`(?<![\p{L}\d.,])`;
const EDGE_AFTER = String.raw`(?![\p{L}\d])`;
const MONEY = new RegExp(
  `${EDGE_BEFORE}(?:(?<pre>${FORM})\\s?:?\\s?(?<a>${NUMBER})(?!\\d)|(?<b>${NUMBER})\\s?(?<post>${FORM})${EDGE_AFTER})`,
  'giu',
);

function currencyFrom(form: string, preferred: string): string | null {
  const hit = CURRENCY_FORMS.find(([pattern]) => new RegExp(`^(?:${pattern})$`, 'iu').test(form));
  if (!hit) return null;
  return hit[1].includes(preferred) ? preferred : (hit[1][0] ?? null);
}

/** Reads 1,250.50 · 1.250,50 · 1250,5 · 1,250 · 12.500 (three decimals only where the currency has them). */
export function parseNumber(text: string, currency: string | null = null): number | null {
  let digits = text.replace(/['’\s]/g, '');
  const dot = digits.lastIndexOf('.');
  const comma = digits.lastIndexOf(',');
  if (dot >= 0 && comma >= 0) {
    const decimal = dot > comma ? '.' : ',';
    digits = digits.split(decimal === '.' ? ',' : '.').join('').replace(decimal, '.');
  } else if (dot >= 0 || comma >= 0) {
    const separator = dot >= 0 ? '.' : ',';
    const parts = digits.split(separator);
    const tail = parts.at(-1) ?? '';
    const threeDecimals = ['KWD', 'BHD', 'OMR', 'JOD', 'TND'].includes(currency ?? '');
    const dotGroups = ['EUR', 'TRY', 'BRL', 'DKK'].includes(currency ?? '');
    const grouped =
      parts.length > 2 || (tail.length === 3 && !threeDecimals && (separator === ',' || dotGroups) && parts[0] !== '0');
    digits = grouped ? parts.join('') : parts.join('.');
  }
  const value = Number(digits);
  return Number.isFinite(value) && value > 0 && value < 1e12 ? value : null;
}

const BALANCE_WORDS =
  /avail|balance|\bbal\b|limit|remaining|outstanding|\bfees?\b|\bvat\b|رصيد|المتاح|متاح|المتبقي|الحد|حد الائتمان|رسوم|عمولة/i;

interface AmountHit {
  amount: number;
  currency: string | null;
}

function findAmount(text: string, preferred: string): AmountHit | null {
  let previousEnd = 0;
  for (const match of text.matchAll(MONEY)) {
    const { pre, a, b, post } = match.groups ?? {};
    // Only the words since the previous amount describe this one.
    const lead = text.slice(previousEnd, match.index).split(/[.;\n]\s/).at(-1) ?? '';
    previousEnd = match.index + match[0].length;
    if (BALANCE_WORDS.test(lead)) continue;
    const currency = currencyFrom((pre ?? post ?? '').trim(), preferred);
    const amount = parseNumber(a ?? b ?? '', currency ?? preferred);
    if (amount !== null) return { amount, currency };
  }

  // No currency written: accept a number that a transaction word points at, or a leading number.
  const bare = [
    new RegExp(`(?:spent|paid|pay|purchase(?:\\s+of)?|amount(?:\\s+of)?|charged|debited|received|sent|withdrawn?|deposit(?:ed)?|خصم|مبلغ|بمبلغ|بقيمة|شراء|دفع|سحب|إيداع|ايداع|إضافة|اضافة)\\s*:?\\s*(${NUMBER})(?![\\d/:-])`, 'iu'),
    new RegExp(`^\\W*(${NUMBER})(?=\\s*(?:\\||,\\s|\\bat\\b|@|-\\s|عند|لدى))`, 'iu'),
  ];
  for (const pattern of bare) {
    const amount = parseNumber(text.match(pattern)?.[1] ?? '', preferred);
    if (amount !== null) return { amount, currency: null };
  }
  return null;
}

/* ------------------------------------------------------------------ type */

const INCOME =
  /payment received|received|credited|\bcredit\b|deposit|refund|revers(?:al|ed)|cash ?back|salary|added to your|تم إضافة|تم اضافة|إضافة مبلغ|اضافة مبلغ|إيداع|ايداع|استلام|استلمت|تحويل وارد|وارد|استرداد|استرجاع|راتب/i;
const EXPENSE =
  /spent|purchas|\bpaid\b|payment|debit|charged|withdraw|\bpos\b|\bsent\b|deduct|bought|transfer(?:red)? to|خصم|شراء|سحب|دفع|مشتريات|تحويل صادر|ارسال|إرسال/i;

function detectType(text: string): TxType {
  const plain = text.replace(/(?:credit|debit|prepaid)\s+card/gi, 'card').replace(/بطاقة\s+(?:الائتمان|الخصم)/g, 'بطاقة');
  const income = plain.search(INCOME);
  if (income < 0) return 'expense';
  const expense = plain.search(EXPENSE);
  return expense < 0 || income <= expense ? 'income' : 'expense';
}

/* -------------------------------------------------------------- merchant */

const STOP = [
  String.raw`\s+(?:on|using|with|via|by|for|from|to|card|ending|ref|reference|dated|avail\w*|balance|bal|your|is|was|has|have|had|txn|trx|transaction|time|date|if|call|new|remaining|auth|approved|successfully)(?![\p{L}\d])`,
  String.raw`\s+(?:at|in)\s+\d`,
  String.raw`\s+(?:بتاريخ|يوم|الساعة|في\s+\d|ببطاقة|بطاقة|من\s+بطاقت|من\s+حساب|باستخدام|رصيد\S*|الرصيد|المتاح|رقم|برقم|مرجع|بنجاح|بمبلغ|بقيمة)`,
  String.raw`[.,;،؛!](?:\s|$)`,
  String.raw`\s*[|\n(]`,
  String.raw`\s+[-–—*#]`,
  String.raw`\s+\d{1,4}[/:.-]\d`,
  String.raw`\s*$`,
].join('|');

// The name sits in a lookahead, so a rejected match never swallows the next one.
const lead = (words: string): RegExp => new RegExp(`(?<![\\p{L}\\d])(?:${words})\\s*:?\\s+(?=(.+?)(?:${STOP}))`, 'giu');

const MERCHANT_LEADS: Record<TxType, RegExp[]> = {
  expense: [lead('at|@|merchant|عند|لدى|لصالح|التاجر'), lead('to|إلى|الى'), lead('from|في|من')],
  income: [lead('from|by|من'), lead('at|@|merchant|عند|لدى'), lead('في')],
};

const NOT_A_MERCHANT =
  /^(?:\d{1,2}[:.]\d{2}|\d[\d/.,-]*$|x{2,}|\*|your\b|the\s+(?:card|account)|card\b|account\b|a\/c|acct|ending|date\b|بطاقت|بطاقة|حساب|رصيد|رقم|مبلغ|خلال\s+\d)/i;

const BRANDS: ReadonlyArray<readonly [RegExp, string]> = [
  [/uber ?eats/i, 'Uber Eats'], [/\buber\b/i, 'Uber'], [/careem/i, 'Careem'], [/talabat/i, 'Talabat'], [/netflix/i, 'Netflix'],
  [/spotify/i, 'Spotify'], [/amzn|amazon/i, 'Amazon'], [/apple\.com|itunes/i, 'Apple'], [/steam(?:games|powered)/i, 'Steam'],
  [/mcdonald/i, "McDonald's"], [/starbucks/i, 'Starbucks'], [/breadfast/i, 'Breadfast'], [/playstation/i, 'PlayStation'],
];

export function cleanMerchant(raw: string): string {
  let name = raw.replace(/\s+/g, ' ').replace(/^[\s"'*.,:;-]+|[\s"'*.,:;-]+$/g, '');
  const brand = BRANDS.find(([pattern]) => pattern.test(name));
  if (brand) return brand[1];
  name = name.replace(/\s+(?:EGY?|USA?|GBR?|SAU?|ARE|AE)$/, '');
  if (name.length > 4 && name === name.toUpperCase()) {
    name = name.replace(/[A-Z][A-Z'’]{3,}/g, (word) => word[0] + word.slice(1).toLowerCase());
  }
  return name.slice(0, 40).trim();
}

function findMerchant(text: string, type: TxType): string {
  for (const pattern of MERCHANT_LEADS[type]) {
    for (const match of text.matchAll(pattern)) {
      const candidate = (match[1] ?? '').trim();
      if (candidate.length < 2 || NOT_A_MERCHANT.test(candidate)) continue;
      const name = cleanMerchant(candidate);
      if (name) return name;
    }
  }
  if (/\batm\b|cash withdrawal|سحب نقدي|صراف/i.test(text)) return 'ATM withdrawal';
  return '';
}

/* ------------------------------------------------------------------ date */

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const MONTH_WORD = '(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?';

/** Finds a date (and time) in the text. Numeric dates are read day first, except for US dollars. */
export function findDate(text: string, now: Date, monthFirst = false): string | null {
  const iso = text.match(/\b(20\d{2})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?\s?(Z|[+-]\d{2}:?\d{2})?)?/);
  if (iso?.[6]) {
    const zone = iso[6] === 'Z' ? 'Z' : iso[6].replace(/^(...):?(..)$/, '$1:$2');
    return plausible(new Date(`${iso[1]}-${iso[2]}-${iso[3]}T${iso[4]}:${iso[5]}:00${zone}`), now);
  }

  let year: number | undefined;
  let month: number | undefined;
  let day: number | undefined;
  const dayMonth = text.match(new RegExp(`\\b(\\d{1,2})[ -]${MONTH_WORD}(?:[ ,-]+(\\d{4}|\\d{2})(?![:\\d]))?`, 'i'));
  const monthDay = text.match(new RegExp(`\\b${MONTH_WORD}\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s+(\\d{4}))?\\b`, 'i'));
  const numeric = text.match(/(?<![\d./-])(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})(?![\d/-])/) ?? text.match(/(?<![\d./-])(\d{1,2})\/(\d{1,2})(?![\d/])/);

  if (iso) [year, month, day] = [Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])];
  else if (dayMonth) [day, month, year] = [Number(dayMonth[1]), MONTHS.indexOf(dayMonth[2]!.toLowerCase()), dayMonth[3] ? Number(dayMonth[3]) : undefined];
  else if (monthDay) [month, day, year] = [MONTHS.indexOf(monthDay[1]!.toLowerCase()), Number(monthDay[2]), monthDay[3] ? Number(monthDay[3]) : undefined];
  else if (numeric) {
    const [first, second] = [Number(numeric[1]), Number(numeric[2])];
    const swap = (monthFirst && first <= 12) || second > 12;
    [day, month] = swap ? [second, first - 1] : [first, second - 1];
    year = numeric[3] ? Number(numeric[3]) : undefined;
  } else return null;

  const assumed = year === undefined;
  if (year === undefined) year = now.getFullYear();
  if (year < 100) year += 2000;

  const clock = text.match(/(?<![\d:/.-])(\d{1,2}):(\d{2})(?::\d{2})?\s*(am|pm|ص|م)?(?![\d:])/i);
  let hours = clock ? Number(clock[1]) : 12;
  if (clock?.[3] && /pm|م/i.test(clock[3]) && hours < 12) hours += 12;
  if (clock?.[3] && /am|ص/i.test(clock[3]) && hours === 12) hours = 0;
  const minutes = clock ? Number(clock[2]) : 0;

  const build = (y: number): Date => new Date(y, month, day, hours, minutes);
  let result = build(year);
  if (result.getMonth() !== month || result.getDate() !== day) return null;
  if (assumed && result.getTime() > now.getTime() + 86_400_000) result = build(year - 1);
  // A date without a time means "that day"; never show it as later than now.
  if (!clock && result > now && result.toDateString() === now.toDateString()) result = now;
  return plausible(result, now);
}

function plausible(date: Date, now: Date): string | null {
  const age = now.getTime() - date.getTime();
  return Number.isFinite(age) && age > -86_400_000 && age < 400 * 86_400_000 ? date.toISOString() : null;
}

/* ---------------------------------------------------------------- alerts */

const ONE_TIME_CODE = /\botp\b|one[- ]?time|verification code|security code|passcode|\bdo not share\b|رمز التحقق|رمز التفعيل|كود التفعيل|كلمة المرور|لا تشارك/i;
const FAILED = /declin|reject|unsuccess|\bfailed\b|insufficient|not approved|could not be|cancell?ed|تم رفض|مرفوض|فشل|غير ناجح|لم تتم|رصيد غير كاف/i;
const REMINDER = /\b(?:is|are) due\b|due (?:date|on)|minimum payment|statement|will be (?:charged|debited)|مستحق|تاريخ الاستحقاق/i;

export function parseAlert(raw: string, context: ParseContext): ParsedAlert {
  const text = normalizeText(raw);
  const now = context.now ?? new Date();
  const type = detectType(text);
  const hit = findAmount(text, context.currency);
  const merchant = findMerchant(text, type) || findPipeMerchant(text);
  const result: ParsedAlert = {
    raw: raw.trim(),
    fingerprint: fingerprint(text),
    status: 'ready',
    type,
    amount: hit?.amount ?? null,
    currency: hit?.currency ?? null,
    merchant,
    category: type === 'income' ? 'other' : categorize(merchant, context.rules, text),
    date: findDate(text, now, context.currency === 'USD'),
  };

  if (ONE_TIME_CODE.test(text)) return { ...result, status: 'skipped', reason: 'One-time code, not a transaction' };
  if (FAILED.test(text)) return { ...result, status: 'skipped', reason: 'Declined or cancelled, so nothing was spent' };
  if (result.amount === null) return { ...result, status: 'skipped', reason: 'No amount found' };
  if (result.currency && result.currency !== context.currency) {
    return { ...result, status: 'review', reason: `In ${result.currency}. Enter what it cost in ${context.currency}` };
  }
  if (REMINDER.test(text)) return { ...result, status: 'review', reason: 'Looks like a reminder, not a payment' };
  return result;
}

/** "150 | Uber | Transport": the tidy format a Shortcut can write. */
function findPipeMerchant(text: string): string {
  const parts = text.split('|').map((part) => part.trim());
  return parts.length > 1 && parts[1] && !/^\d/.test(parts[1]) ? cleanMerchant(parts[1]) : '';
}

/** Splits a pasted inbox into separate alerts while keeping multi-line messages whole. */
export function splitAlerts(text: string, currency: string): string[] {
  const alerts: string[] = [];
  for (const block of normalizeText(text).split(/\n\s*\n/)) {
    const lines = block.split('\n').map((line) => line.trim()).filter(Boolean);
    const starts = lines.map((line) => /add_tx=/i.test(line) || findAmount(line, currency) !== null);
    if (starts.filter(Boolean).length < 2) {
      if (lines.length) alerts.push(lines.join('\n'));
      continue;
    }
    let current: string[] = [];
    lines.forEach((line, index) => {
      if (starts[index] && current.length) {
        alerts.push(current.join('\n'));
        current = [];
      }
      current.push(line);
    });
    if (current.length) alerts.push(current.join('\n'));
  }
  return alerts;
}
