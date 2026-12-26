export interface Currency {
  code: string;
  name: string;
  symbol: string;
  decimals: number;
}

const make = (code: string, name: string, symbol = code, decimals = 2): Currency => ({ code, name, symbol, decimals });

export const CURRENCIES: readonly Currency[] = [
  make('EGP', 'Egyptian Pound', 'E£'),
  make('USD', 'US Dollar', '$'),
  make('EUR', 'Euro', '€'),
  make('GBP', 'British Pound', '£'),
  make('SAR', 'Saudi Riyal', 'SAR'),
  make('AED', 'UAE Dirham', 'AED'),
  make('KWD', 'Kuwaiti Dinar', 'KWD', 3),
  make('QAR', 'Qatari Riyal', 'QAR'),
  make('BHD', 'Bahraini Dinar', 'BHD', 3),
  make('OMR', 'Omani Rial', 'OMR', 3),
  make('JOD', 'Jordanian Dinar', 'JOD', 3),
  make('MAD', 'Moroccan Dirham', 'MAD'),
  make('TND', 'Tunisian Dinar', 'TND', 3),
  make('TRY', 'Turkish Lira', '₺'),
  make('INR', 'Indian Rupee', '₹'),
  make('PKR', 'Pakistani Rupee', 'Rs'),
  make('CAD', 'Canadian Dollar', 'C$'),
  make('AUD', 'Australian Dollar', 'A$'),
  make('NZD', 'New Zealand Dollar', 'NZ$'),
  make('SGD', 'Singapore Dollar', 'S$'),
  make('HKD', 'Hong Kong Dollar', 'HK$'),
  make('CHF', 'Swiss Franc', 'CHF'),
  make('SEK', 'Swedish Krona', 'SEK'),
  make('NOK', 'Norwegian Krone', 'NOK'),
  make('DKK', 'Danish Krone', 'DKK'),
  make('PLN', 'Polish Zloty', 'zł'),
  make('JPY', 'Japanese Yen', '¥', 0),
  make('CNY', 'Chinese Yuan', 'CN¥'),
  make('KRW', 'South Korean Won', '₩', 0),
  make('BRL', 'Brazilian Real', 'R$'),
  make('MXN', 'Mexican Peso', 'MX$'),
  make('ZAR', 'South African Rand', 'R'),
  make('NGN', 'Nigerian Naira', '₦'),
  make('KES', 'Kenyan Shilling', 'KSh'),
];

const byCode = new Map(CURRENCIES.map((currency) => [currency.code, currency]));
export const currencyOf = (code: string): Currency => byCode.get(code) ?? CURRENCIES[0]!;
export const isCurrency = (code: unknown): code is string => typeof code === 'string' && byCode.has(code);

/** Balances and totals are stored rounded, so 0.1 + 0.2 never leaks into the UI. */
export const round = (value: number): number => Math.round((value + Number.EPSILON) * 1000) / 1000;

const formatters = new Map<string, Intl.NumberFormat>();
function formatter(min: number, max: number): Intl.NumberFormat {
  const key = `${min}:${max}`;
  let hit = formatters.get(key);
  if (!hit) {
    hit = new Intl.NumberFormat('en-US', { minimumFractionDigits: min, maximumFractionDigits: max });
    formatters.set(key, hit);
  }
  return hit;
}

/** "E£" hugs the number; letter codes such as "AED" get a (non-breaking) space. */
export const symbolPrefix = (code: string): string => {
  const { symbol } = currencyOf(code);
  return /^[A-Za-z]{2,}$/.test(symbol) ? `${symbol}\u00a0` : symbol;
};

export interface FormatOptions {
  /** 'auto' hides ".00" on whole amounts. */
  decimals?: 'auto' | 'none' | 'always';
  sign?: boolean;
}

export function formatNumber(value: number, code: string, decimals: FormatOptions['decimals'] = 'auto'): string {
  const { decimals: max } = currencyOf(code);
  const abs = Math.abs(value);
  const whole = decimals === 'none' || (decimals === 'auto' && Math.abs(abs - Math.round(abs)) < 0.0005);
  return whole ? formatter(0, 0).format(abs) : formatter(max, max).format(abs);
}

export function formatMoney(value: number, code: string, { decimals = 'auto', sign = false }: FormatOptions = {}): string {
  const text = formatNumber(value, code, decimals);
  const isZero = !/[1-9]/.test(text);
  const prefix = isZero ? '' : value < 0 ? '\u2212' : sign ? '+' : '';
  return `${prefix}${symbolPrefix(code)}${text}`;
}

/** For axes and tight spots: 950, 12.5K, 1.2M. */
export function formatCompact(value: number, code: string, withSymbol = true): string {
  const abs = Math.abs(value);
  const [divisor, suffix] = abs >= 999_500_000 ? [1e9, 'B'] : abs >= 999_500 ? [1e6, 'M'] : abs >= 10_000 ? [1e3, 'K'] : [1, ''];
  const scaled = abs / divisor;
  const digits = suffix && scaled < 100 ? 1 : 0;
  const text = formatter(0, digits).format(scaled);
  return `${value < 0 && /[1-9]/.test(text) ? '\u2212' : ''}${withSymbol ? symbolPrefix(code) : ''}${text}${suffix}`;
}
