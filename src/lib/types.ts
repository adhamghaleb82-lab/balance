export type CategoryId =
  | 'transport'
  | 'food'
  | 'groceries'
  | 'bills'
  | 'shopping'
  | 'health'
  | 'entertainment'
  | 'subscriptions'
  | 'other';

export type TxType = 'expense' | 'income';
export type TxSource = 'manual' | 'alert' | 'shortcut' | 'bill' | 'demo';

export interface Transaction {
  id: string;
  type: TxType;
  amount: number;
  /** Merchant, or where the money came from. May be empty. */
  merchant: string;
  /** Ignored for income. */
  category: CategoryId;
  /** ISO timestamp. */
  date: string;
  source: TxSource;
  /** The balance this moved. Missing means it never touched a balance (demo history). */
  accountId?: string;
  note?: string;
  /** Hash of the alert text, so the same alert is never logged twice. */
  fingerprint?: string;
  billId?: string;
  billMonth?: string;
  demo?: true;
}

export type AccountType = 'card' | 'cash' | 'wallet' | 'savings';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
}

export interface Bill {
  id: string;
  name: string;
  amount: number;
  /** Day of month, 1 to 31. Clamped in shorter months. */
  dueDay: number;
  category: CategoryId;
  /** Month key ("2026-12") to the id of the transaction that paid it. */
  paid: Record<string, string>;
  demo?: true;
}

export type GoalIcon = 'shield' | 'cpu' | 'plane' | 'car' | 'home' | 'gift' | 'study' | 'star';

export interface Goal {
  id: string;
  name: string;
  icon: GoalIcon;
  target: number;
  saved: number;
  /** "YYYY-MM-DD" */
  targetDate?: string;
  demo?: true;
}

export type IncomeSource = 'allowance' | 'salary' | 'freelance' | 'side-hustle' | 'multiple';
export type ThemePref = 'system' | 'light' | 'dark';
export type Timeframe = 'today' | 'week' | 'month' | 'year';
export type TabId = 'home' | 'budget' | 'bills' | 'worth' | 'forecast';

export interface QuizAnswers {
  top: CategoryId[];
  eatingOut: 0 | 1 | 2 | 3;
  commute: 'walk' | 'public' | 'rides' | 'car';
  subscriptions: 0 | 1 | 2 | 3;
  spare: 'save' | 'play' | 'shop' | 'social';
}

export interface Profile {
  incomeSource: IncomeSource;
  monthlyIncome: number;
  savePerMonth: number;
  emergencyPerMonth: number;
  quiz: QuizAnswers;
  /** ISO timestamp of the last time the plan was generated. */
  plannedAt: string;
}

export interface ForecastPrefs {
  years: number;
  mode: 'savings' | 'invested';
  savingsRate: number;
  investedRate: number;
  /** null follows the plan (savings + emergency fund). */
  monthly: number | null;
}

export interface AppState {
  version: 1;
  onboarded: boolean;
  prefs: { theme: ThemePref; currency: string; defaultAccountId: string };
  profile: Profile;
  budget: number;
  limits: Record<CategoryId, number>;
  accounts: Account[];
  transactions: Transaction[];
  bills: Bill[];
  goals: Goal[];
  forecast: ForecastPrefs;
  /** Categories learned from the user's own edits, keyed by normalised merchant. */
  merchantRules: Record<string, CategoryId>;
}
