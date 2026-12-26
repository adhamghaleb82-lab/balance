import { CATEGORY_IDS, isCategoryId } from './categories';
import { isCurrency, round } from './currency';
import { DEFAULT_QUIZ, limitsFrom } from './plan';
import type {
  Account, AccountType, AppState, Bill, CategoryId, Goal, GoalIcon, IncomeSource, Profile, QuizAnswers, ThemePref,
  Transaction, TxSource,
} from './types';

export const uid = (): string =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;

const ZONES: Record<string, string> = {
  'Africa/Cairo': 'EGP', 'Asia/Riyadh': 'SAR', 'Asia/Dubai': 'AED', 'Asia/Kuwait': 'KWD', 'Asia/Qatar': 'QAR', 'Asia/Bahrain': 'BHD',
  'Asia/Muscat': 'OMR', 'Asia/Amman': 'JOD', 'Africa/Casablanca': 'MAD', 'Africa/Tunis': 'TND', 'Europe/Istanbul': 'TRY',
  'Asia/Kolkata': 'INR', 'Asia/Calcutta': 'INR', 'Asia/Karachi': 'PKR', 'Europe/London': 'GBP', 'Europe/Zurich': 'CHF',
  'Africa/Johannesburg': 'ZAR', 'Africa/Lagos': 'NGN', 'Africa/Nairobi': 'KES', 'Asia/Tokyo': 'JPY', 'Asia/Seoul': 'KRW',
  'Asia/Singapore': 'SGD', 'Asia/Hong_Kong': 'HKD', 'Asia/Shanghai': 'CNY',
};

/** Where the phone is says more than its language: plenty of iPhones in Cairo are set to English (US). */
export function guessCurrency(
  language = globalThis.navigator?.language ?? '',
  zone = Intl.DateTimeFormat().resolvedOptions().timeZone,
): string {
  if (ZONES[zone]) return ZONES[zone];
  const region = language.split('-').at(-1)?.toUpperCase() ?? '';
  const map: Record<string, string> = {
    EG: 'EGP', US: 'USD', GB: 'GBP', SA: 'SAR', AE: 'AED', KW: 'KWD', QA: 'QAR', BH: 'BHD', OM: 'OMR', JO: 'JOD', MA: 'MAD',
    TN: 'TND', TR: 'TRY', IN: 'INR', PK: 'PKR', CA: 'CAD', AU: 'AUD', NZ: 'NZD', SG: 'SGD', HK: 'HKD', CH: 'CHF', SE: 'SEK',
    NO: 'NOK', DK: 'DKK', PL: 'PLN', JP: 'JPY', CN: 'CNY', KR: 'KRW', BR: 'BRL', MX: 'MXN', ZA: 'ZAR', NG: 'NGN', KE: 'KES',
    DE: 'EUR', FR: 'EUR', IT: 'EUR', ES: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', IE: 'EUR', PT: 'EUR', FI: 'EUR', GR: 'EUR',
  };
  return map[region] ?? 'EGP';
}

export function createInitialState(): AppState {
  return {
    version: 1,
    onboarded: false,
    prefs: { theme: 'system', currency: guessCurrency(), defaultAccountId: 'card' },
    profile: {
      incomeSource: 'salary', monthlyIncome: 0, savePerMonth: 0, emergencyPerMonth: 0, quiz: { ...DEFAULT_QUIZ }, plannedAt: '',
    },
    budget: 0,
    limits: limitsFrom(0, DEFAULT_QUIZ),
    accounts: [
      { id: 'card', name: 'Card', type: 'card', balance: 0 },
      { id: 'cash', name: 'Cash', type: 'cash', balance: 0 },
      { id: 'wallet', name: 'Wallet', type: 'wallet', balance: 0 },
    ],
    transactions: [],
    bills: [],
    goals: [],
    forecast: { years: 10, mode: 'savings', savingsRate: 3, investedRate: 7, monthly: null },
    merchantRules: {},
  };
}

/* ---- Reading saved or imported data. Nothing here trusts its input. ---- */

type Dict = Record<string, unknown>;
const dict = (value: unknown): Dict => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Dict) : {});
const list = (value: unknown): Dict[] => (Array.isArray(value) ? value.map(dict) : []);
const text = (value: unknown, max = 80, fallback = ''): string => (typeof value === 'string' ? value.slice(0, max) : fallback);
const number = (value: unknown, min: number, max: number, fallback: number): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, round(value))) : fallback;
const oneOf = <T extends string>(value: unknown, options: readonly T[], fallback: T): T =>
  options.includes(value as T) ? (value as T) : fallback;
const isDate = (value: unknown): value is string => typeof value === 'string' && !Number.isNaN(Date.parse(value));
const MAX = 1e12;

const category = (value: unknown): CategoryId => (isCategoryId(value) ? value : 'other');
const step = (value: unknown, fallback: 0 | 1 | 2 | 3): 0 | 1 | 2 | 3 =>
  value === 0 || value === 1 || value === 2 || value === 3 ? value : fallback;

function readTransaction(raw: Dict): Transaction | null {
  const amount = number(raw.amount, 0, MAX, 0);
  if (!amount || !isDate(raw.date)) return null;
  const tx: Transaction = {
    id: text(raw.id) || uid(),
    type: oneOf(raw.type, ['expense', 'income'] as const, 'expense'),
    amount,
    merchant: text(raw.merchant),
    category: category(raw.category),
    date: new Date(raw.date).toISOString(),
    source: oneOf<TxSource>(raw.source, ['manual', 'alert', 'shortcut', 'bill', 'demo'], 'manual'),
  };
  for (const key of ['accountId', 'note', 'fingerprint', 'billId', 'billMonth'] as const) {
    const value = text(raw[key], 200);
    if (value) tx[key] = value;
  }
  if (raw.demo === true) tx.demo = true;
  return tx;
}

function readBill(raw: Dict): Bill | null {
  const name = text(raw.name, 60);
  const amount = number(raw.amount, 0, MAX, 0);
  if (!name || !amount) return null;
  const paid = Object.fromEntries(
    Object.entries(dict(raw.paid)).filter((entry): entry is [string, string] => /^\d{4}-\d{2}$/.test(entry[0]) && typeof entry[1] === 'string'),
  );
  return {
    id: text(raw.id) || uid(), name, amount, dueDay: Math.round(number(raw.dueDay, 1, 31, 1)), category: category(raw.category), paid,
    ...(raw.demo === true && { demo: true as const }),
  };
}

const GOAL_ICONS: readonly GoalIcon[] = ['shield', 'cpu', 'plane', 'car', 'home', 'gift', 'study', 'star'];

function readGoal(raw: Dict): Goal | null {
  const name = text(raw.name, 60);
  const target = number(raw.target, 0, MAX, 0);
  if (!name || !target) return null;
  return {
    id: text(raw.id) || uid(), name, target, icon: oneOf(raw.icon, GOAL_ICONS, 'star'), saved: number(raw.saved, 0, MAX, 0),
    ...(typeof raw.targetDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(raw.targetDate) && { targetDate: raw.targetDate }),
    ...(raw.demo === true && { demo: true as const }),
  };
}

function readAccount(raw: Dict): Account | null {
  const name = text(raw.name, 40);
  if (!name) return null;
  return {
    id: text(raw.id) || uid(), name,
    type: oneOf<AccountType>(raw.type, ['card', 'cash', 'wallet', 'savings'], 'card'),
    balance: number(raw.balance, -MAX, MAX, 0),
  };
}

function readQuiz(raw: Dict): QuizAnswers {
  return {
    top: (Array.isArray(raw.top) ? raw.top : []).filter(isCategoryId).slice(0, 3),
    eatingOut: step(raw.eatingOut, DEFAULT_QUIZ.eatingOut),
    commute: oneOf(raw.commute, ['walk', 'public', 'rides', 'car'] as const, DEFAULT_QUIZ.commute),
    subscriptions: step(raw.subscriptions, DEFAULT_QUIZ.subscriptions),
    spare: oneOf(raw.spare, ['save', 'play', 'shop', 'social'] as const, DEFAULT_QUIZ.spare),
  };
}

function uniqueById<T extends { id: string }>(items: Array<T | null>): T[] {
  const seen = new Set<string>();
  return items.filter((item): item is T => item !== null && !seen.has(item.id) && Boolean(seen.add(item.id)));
}

/** Rebuilds a valid state from anything: old versions, edited backups, damaged storage. */
export function readState(input: unknown): AppState {
  const raw = dict(input);
  const base = createInitialState();
  const prefs = dict(raw.prefs);
  const profile = dict(raw.profile);
  const forecast = dict(raw.forecast);
  const limits = dict(raw.limits);
  const accounts = uniqueById(list(raw.accounts).map(readAccount));
  const usable = accounts.length ? accounts : base.accounts;
  const budget = number(raw.budget, 0, MAX, 0);
  const quiz = readQuiz(dict(profile.quiz));
  const fallbackLimits = limitsFrom(budget, quiz);
  const readProfile: Profile = {
    incomeSource: oneOf<IncomeSource>(profile.incomeSource, ['allowance', 'salary', 'freelance', 'side-hustle', 'multiple'], 'salary'),
    monthlyIncome: number(profile.monthlyIncome, 0, MAX, 0),
    savePerMonth: number(profile.savePerMonth, 0, MAX, 0),
    emergencyPerMonth: number(profile.emergencyPerMonth, 0, MAX, 0),
    quiz,
    plannedAt: isDate(profile.plannedAt) ? profile.plannedAt : '',
  };
  return {
    version: 1,
    onboarded: raw.onboarded === true,
    prefs: {
      theme: oneOf<ThemePref>(prefs.theme, ['system', 'light', 'dark'], 'system'),
      currency: isCurrency(prefs.currency) ? prefs.currency : base.prefs.currency,
      defaultAccountId: usable.some((account) => account.id === prefs.defaultAccountId) ? String(prefs.defaultAccountId) : usable[0]!.id,
    },
    profile: readProfile,
    budget,
    limits: Object.fromEntries(CATEGORY_IDS.map((id) => [id, number(limits[id], 0, MAX, fallbackLimits[id])])) as Record<CategoryId, number>,
    accounts: usable,
    transactions: uniqueById(list(raw.transactions).map(readTransaction)),
    bills: uniqueById(list(raw.bills).map(readBill)),
    goals: uniqueById(list(raw.goals).map(readGoal)),
    forecast: {
      years: Math.round(number(forecast.years, 1, 30, base.forecast.years)),
      mode: oneOf(forecast.mode, ['savings', 'invested'] as const, 'savings'),
      savingsRate: number(forecast.savingsRate, 0, 30, base.forecast.savingsRate),
      investedRate: number(forecast.investedRate, 0, 30, base.forecast.investedRate),
      monthly: typeof forecast.monthly === 'number' ? number(forecast.monthly, 0, MAX, 0) : null,
    },
    merchantRules: Object.fromEntries(
      Object.entries(dict(raw.merchantRules)).filter((entry): entry is [string, CategoryId] => isCategoryId(entry[1])).slice(0, 2000),
    ),
  };
}
