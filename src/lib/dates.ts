export const DAY = 86_400_000;

export const startOfDay = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), date.getDate());
export const addDays = (date: Date, days: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + days, date.getHours(), date.getMinutes(), date.getSeconds());
export const startOfMonth = (date: Date): Date => new Date(date.getFullYear(), date.getMonth(), 1);
export const daysInMonth = (date: Date): number => new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
/** Whole calendar days between two dates. Rounding absorbs daylight-saving shifts. */
export const daysBetween = (from: Date, to: Date): number =>
  Math.round((startOfDay(to).getTime() - startOfDay(from).getTime()) / DAY);

const pad = (value: number): string => String(value).padStart(2, '0');
export const monthKey = (date: Date): string => `${date.getFullYear()}-${pad(date.getMonth() + 1)}`;
export const dayKey = (date: Date): string => `${monthKey(date)}-${pad(date.getDate())}`;
/** Parses "YYYY-MM-DD" as a local date. new Date("YYYY-MM-DD") would be UTC. */
export function fromDayKey(key: string): Date {
  const [year = 1970, month = 1, day = 1] = key.split('-').map(Number);
  return new Date(year, month - 1, day);
}

/** First weekday for the phone's region (Saturday in Egypt, Sunday in the US...). 0 = Sunday. */
function firstWeekday(): number {
  try {
    const locale = new Intl.Locale(navigator.language) as Intl.Locale & {
      getWeekInfo?: () => { firstDay: number };
      weekInfo?: { firstDay: number };
    };
    const info = locale.getWeekInfo?.() ?? locale.weekInfo;
    return info ? info.firstDay % 7 : 1;
  } catch {
    return 1;
  }
}

export function startOfWeek(date: Date, first = firstWeekday()): Date {
  return addDays(startOfDay(date), -((date.getDay() - first + 7) % 7));
}

const MONTH = new Intl.DateTimeFormat('en-US', { month: 'long' });
const SHORT_DAY = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
const LONG_DAY = new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
const WITH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
const MONTH_YEAR = new Intl.DateTimeFormat('en-US', { month: 'short', year: 'numeric' });
const TIME = new Intl.DateTimeFormat('en-US', { hour: 'numeric', minute: '2-digit' });

export const monthName = (date: Date): string => MONTH.format(date);
export const shortDay = (date: Date): string => SHORT_DAY.format(date);
export const longDay = (date: Date): string => LONG_DAY.format(date);
export const monthYear = (date: Date): string => MONTH_YEAR.format(date);
export const timeOf = (date: Date): string => TIME.format(date);

export function relativeDay(date: Date, now: Date): string {
  const days = daysBetween(date, now);
  if (days === 0) return 'Today';
  if (days === 1) return 'Yesterday';
  if (days === -1) return 'Tomorrow';
  return date.getFullYear() === now.getFullYear() ? SHORT_DAY.format(date) : WITH_YEAR.format(date);
}
