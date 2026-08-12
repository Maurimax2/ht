import { describe, expect, it } from 'vitest';
import {
  addDaysKey,
  addMonthsKey,
  daysBetween,
  isValidDateKey,
  monthEnd,
  monthsBetweenKeys,
  toDateKey,
  toWeekKey,
  weekDays,
  weekKeyToStart,
  weekStartKey,
} from '../date';

describe('date keys', () => {
  it('formats a local date without timezone drift', () => {
    // 23:30 local on the 12th must still be the 12th, not the 13th in UTC.
    expect(toDateKey(new Date(2026, 7, 12, 23, 30))).toBe('2026-08-12');
    expect(toDateKey(new Date(2026, 7, 12, 0, 15))).toBe('2026-08-12');
  });

  it('validates properly, including impossible dates', () => {
    expect(isValidDateKey('2026-08-12')).toBe(true);
    expect(isValidDateKey('2026-02-30')).toBe(false);
    expect(isValidDateKey('not-a-date')).toBe(false);
    expect(isValidDateKey(undefined)).toBe(false);
  });

  it('crosses month and year boundaries', () => {
    expect(addDaysKey('2026-08-31', 1)).toBe('2026-09-01');
    expect(addDaysKey('2026-01-01', -1)).toBe('2025-12-31');
    expect(daysBetween('2025-12-28', '2026-01-03')).toBe(6);
  });

  it('clamps month arithmetic to a valid day', () => {
    expect(addMonthsKey('2026-01-31', 1)).toBe('2026-02-28');
    expect(addMonthsKey('2024-01-31', 1)).toBe('2024-02-29');
  });

  it('handles leap years in month ends', () => {
    expect(monthEnd('2024-02')).toBe('2024-02-29');
    expect(monthEnd('2026-02')).toBe('2026-02-28');
  });
});

describe('weeks', () => {
  it('honours the first-day-of-week setting', () => {
    // 2026-08-12 is a Wednesday.
    expect(weekStartKey('2026-08-12', 1)).toBe('2026-08-10');
    expect(weekStartKey('2026-08-12', 0)).toBe('2026-08-09');
  });

  it('round-trips a week key back to its own start', () => {
    for (const date of ['2026-01-01', '2026-08-12', '2026-12-31', '2025-12-29']) {
      const key = toWeekKey(date, 1);
      expect(weekKeyToStart(key, 1)).toBe(weekStartKey(date, 1));
    }
  });

  it('returns seven consecutive days', () => {
    const days = weekDays(toWeekKey('2026-08-12', 1), 1);
    expect(days).toHaveLength(7);
    expect(daysBetween(days[0], days[6])).toBe(6);
  });
});

describe('month ranges', () => {
  it('lists every month a period spans, inclusive', () => {
    expect(monthsBetweenKeys('2026-08-12', '2026-10-05')).toEqual(['2026-08', '2026-09', '2026-10']);
    expect(monthsBetweenKeys('2026-08-12', '2026-08-30')).toEqual(['2026-08']);
    expect(monthsBetweenKeys('2026-12-01', '2027-01-15')).toEqual(['2026-12', '2027-01']);
  });
});
