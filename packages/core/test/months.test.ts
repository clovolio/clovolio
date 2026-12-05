import { describe, expect, it } from 'vitest';
import {
  addMonths,
  compareMonths,
  currentMonth,
  isDue,
  isMonth,
  monthsBetween,
} from '../src/months.ts';

describe('months', () => {
  it('validates YYYY-MM', () => {
    expect(isMonth('2026-12')).toBe(true);
    expect(isMonth('2026-13')).toBe(false);
    expect(isMonth('2026-1')).toBe(false);
    expect(isMonth('26-01')).toBe(false);
  });
  it('adds and compares', () => {
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addMonths('2026-05', 15)).toBe('2027-08');
    expect(compareMonths('2026-11', '2026-12')).toBe(-1);
    expect(compareMonths('2027-01', '2026-12')).toBe(1);
    expect(compareMonths('2026-12', '2026-12')).toBe(0);
    expect(monthsBetween('2026-12', '2028-03')).toBe(15);
  });
  it('uses the time zone for the current month', () => {
    const now = new Date('2026-11-30T18:30:00Z'); // 01:30 on 1 Dec in Jakarta
    expect(currentMonth(now, 'Asia/Jakarta')).toBe('2026-12');
    expect(currentMonth(now, 'UTC')).toBe('2026-11');
  });
  it('is due when the current month has no saved check-in', () => {
    expect(isDue(null, '2026-12')).toBe(true);
    expect(isDue('2026-11', '2026-12')).toBe(true);
    expect(isDue('2026-12', '2026-12')).toBe(false);
  });
});

describe('month errors', () => {
  it('throws on invalid months', () => {
    expect(() => addMonths('2026-13', 1)).toThrow(/Not a month/);
  });
});
