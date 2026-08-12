/**
 * Calendar helpers.
 *
 * The app deliberately separates two notions of time:
 *  - `DateKey` (`YYYY-MM-DD`): a calendar day in the *device's local* timezone.
 *    Deadlines, plans and logs use this so that changing timezone or crossing
 *    midnight in UTC never shifts a study day.
 *  - epoch milliseconds: an instant, used for sessions and timers.
 *
 * Everything here is pure and framework-free so the planner and analytics can
 * be unit tested without a DOM.
 */
import type { DateKey, MonthKey, WeekKey } from '@/db/types';

export const MS_MINUTE = 60_000;
export const MS_HOUR = 3_600_000;
export const MS_DAY = 86_400_000;

const pad = (n: number) => String(n).padStart(2, '0');

/* -------------------------------------------------------------------------- *
 * DateKey <-> Date
 * -------------------------------------------------------------------------- */

export function toDateKey(input: Date | number = new Date()): DateKey {
  const d = typeof input === 'number' ? new Date(input) : input;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Parses a DateKey into a local Date at 00:00. Invalid input returns today. */
export function fromDateKey(key: DateKey): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key ?? '');
  if (!m) return startOfDay(new Date());
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  d.setHours(0, 0, 0, 0);
  return d;
}

export function isValidDateKey(key: unknown): key is DateKey {
  if (typeof key !== 'string') return false;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return false;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return (
    d.getFullYear() === Number(m[1]) &&
    d.getMonth() === Number(m[2]) - 1 &&
    d.getDate() === Number(m[3])
  );
}

export function todayKey(): DateKey {
  return toDateKey(new Date());
}

export function startOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(0, 0, 0, 0);
  return c;
}

export function endOfDay(d: Date): Date {
  const c = new Date(d);
  c.setHours(23, 59, 59, 999);
  return c;
}

export function addDaysKey(key: DateKey, days: number): DateKey {
  const d = fromDateKey(key);
  d.setDate(d.getDate() + days);
  return toDateKey(d);
}

export function addMonthsKey(key: DateKey, months: number): DateKey {
  const d = fromDateKey(key);
  const targetMonth = d.getMonth() + months;
  const probe = new Date(d.getFullYear(), targetMonth, 1);
  // Clamp to the last valid day of the target month (31 Jan + 1 month => 28/29 Feb).
  const lastDay = new Date(probe.getFullYear(), probe.getMonth() + 1, 0).getDate();
  probe.setDate(Math.min(d.getDate(), lastDay));
  return toDateKey(probe);
}

/** Whole days from `a` to `b`; negative when `b` is in the past. */
export function daysBetween(a: DateKey, b: DateKey): number {
  const ms = fromDateKey(b).getTime() - fromDateKey(a).getTime();
  return Math.round(ms / MS_DAY);
}

export function daysFromToday(key: DateKey): number {
  return daysBetween(todayKey(), key);
}

export function isPast(key: DateKey): boolean {
  return daysFromToday(key) < 0;
}

export function isToday(key: DateKey): boolean {
  return key === todayKey();
}

export function clampDateKey(key: DateKey, min: DateKey, max: DateKey): DateKey {
  if (daysBetween(min, key) < 0) return min;
  if (daysBetween(key, max) < 0) return max;
  return key;
}

export function rangeKeys(from: DateKey, to: DateKey, maxDays = 800): DateKey[] {
  const out: DateKey[] = [];
  const total = daysBetween(from, to);
  if (total < 0) return out;
  const n = Math.min(total, maxDays);
  for (let i = 0; i <= n; i += 1) out.push(addDaysKey(from, i));
  return out;
}

/** True when `key` lies inside [from, to] inclusive. */
export function withinRange(key: DateKey, from: DateKey, to: DateKey): boolean {
  return daysBetween(from, key) >= 0 && daysBetween(key, to) >= 0;
}

/** Fractional overlap of [aStart,aEnd] with [bStart,bEnd], in days. */
export function overlapDays(
  aStart: DateKey,
  aEnd: DateKey,
  bStart: DateKey,
  bEnd: DateKey,
): number {
  const start = daysBetween(aStart, bStart) > 0 ? bStart : aStart;
  const end = daysBetween(aEnd, bEnd) < 0 ? aEnd : bEnd;
  const d = daysBetween(start, end);
  return d < 0 ? 0 : d + 1;
}

/* -------------------------------------------------------------------------- *
 * Months
 * -------------------------------------------------------------------------- */

export function toMonthKey(key: DateKey | Date = new Date()): MonthKey {
  const d = typeof key === 'string' ? fromDateKey(key) : key;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

export function monthStart(month: MonthKey): DateKey {
  return `${month}-01`;
}

export function monthEnd(month: MonthKey): DateKey {
  const [y, m] = month.split('-').map(Number);
  return toDateKey(new Date(y, m, 0));
}

export function addMonths(month: MonthKey, delta: number): MonthKey {
  const [y, m] = month.split('-').map(Number);
  return toMonthKey(new Date(y, m - 1 + delta, 1));
}

export function monthLabel(month: MonthKey, locale = 'en-GB'): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString(locale, { month: 'long', year: 'numeric' });
}

export function monthsBetweenKeys(from: DateKey, to: DateKey): MonthKey[] {
  const out: MonthKey[] = [];
  let cur = toMonthKey(from);
  const last = toMonthKey(to);
  let guard = 0;
  while (guard < 240) {
    out.push(cur);
    if (cur === last) break;
    cur = addMonths(cur, 1);
    guard += 1;
  }
  return out;
}

/* -------------------------------------------------------------------------- *
 * Weeks — honour the user's "first day of week" setting
 * -------------------------------------------------------------------------- */

export function weekStartKey(key: DateKey, firstDay: 0 | 1 = 1): DateKey {
  const d = fromDateKey(key);
  const diff = (d.getDay() - firstDay + 7) % 7;
  d.setDate(d.getDate() - diff);
  return toDateKey(d);
}

export function weekEndKey(key: DateKey, firstDay: 0 | 1 = 1): DateKey {
  return addDaysKey(weekStartKey(key, firstDay), 6);
}

/**
 * The first week-start of a year, used as the anchor for week numbering.
 *
 * Numbering weeks from 1 January is the classic source of off-by-one bugs,
 * because 1 January is rarely a week boundary. Anchoring to the week that
 * *contains* it means the gap between any two week starts is always an exact
 * multiple of seven days, which makes `toWeekKey` and `weekKeyToStart` true
 * inverses of each other — including across a year boundary.
 */
function weekAnchor(year: number, firstDay: 0 | 1): DateKey {
  return weekStartKey(`${year}-01-01`, firstDay);
}

export function toWeekKey(key: DateKey, firstDay: 0 | 1 = 1): WeekKey {
  const start = weekStartKey(key, firstDay);
  const year = fromDateKey(start).getFullYear();
  const week = Math.round(daysBetween(weekAnchor(year, firstDay), start) / 7) + 1;
  return `${year}-W${pad(week)}`;
}

export function weekKeyToStart(weekKey: WeekKey, firstDay: 0 | 1 = 1): DateKey {
  const m = /^(\d{4})-W(\d{1,2})$/.exec(weekKey);
  if (!m) return weekStartKey(todayKey(), firstDay);
  return addDaysKey(weekAnchor(Number(m[1]), firstDay), (Number(m[2]) - 1) * 7);
}

export function addWeeks(weekKey: WeekKey, delta: number, firstDay: 0 | 1 = 1): WeekKey {
  const start = weekKeyToStart(weekKey, firstDay);
  return toWeekKey(addDaysKey(start, delta * 7), firstDay);
}

export function weekDays(weekKey: WeekKey, firstDay: 0 | 1 = 1): DateKey[] {
  const start = weekKeyToStart(weekKey, firstDay);
  return Array.from({ length: 7 }, (_, i) => addDaysKey(start, i));
}

/* -------------------------------------------------------------------------- *
 * Formatting
 * -------------------------------------------------------------------------- */

export type DateFormat = 'dmy' | 'mdy' | 'iso';

export function formatDateKey(key: DateKey, format: DateFormat = 'dmy', withYear = false): string {
  if (!isValidDateKey(key)) return '—';
  const d = fromDateKey(key);
  if (format === 'iso') return key;
  const opts: Intl.DateTimeFormatOptions = withYear
    ? { day: 'numeric', month: 'short', year: 'numeric' }
    : { day: 'numeric', month: 'short' };
  return d.toLocaleDateString(format === 'mdy' ? 'en-US' : 'en-GB', opts);
}

export function formatLongDate(key: DateKey, locale = 'en-GB'): string {
  return fromDateKey(key).toLocaleDateString(locale, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });
}

export function weekdayShort(key: DateKey, locale = 'en-GB'): string {
  return fromDateKey(key).toLocaleDateString(locale, { weekday: 'short' });
}

/** "in 5 days" / "3 days ago" / "today" / "tomorrow". */
export function relativeDay(key: DateKey): string {
  const d = daysFromToday(key);
  if (d === 0) return 'today';
  if (d === 1) return 'tomorrow';
  if (d === -1) return 'yesterday';
  if (d > 0) return `in ${d} days`;
  return `${Math.abs(d)} days ago`;
}

export function minutesToClock(min: number): string {
  const m = Math.max(0, Math.round(min));
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}

export function clockToMinutes(value: string): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
  if (!m) return 0;
  return Math.min(1439, Number(m[1]) * 60 + Number(m[2]));
}

export function timeOfDay(ts: number): string {
  const d = new Date(ts);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function greeting(now = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Still up';
  if (h < 12) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}
