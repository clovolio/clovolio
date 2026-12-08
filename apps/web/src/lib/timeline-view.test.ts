import { describe, expect, it } from 'vitest';
import { nearestIndex, yearPage } from './timeline-view.ts';

describe('nearestIndex', () => {
  it('maps a position to the closest month, clamped to the chart', () => {
    // 5 months from x = 50, 100 px apart.
    expect(nearestIndex(50, 50, 400, 5)).toBe(0);
    expect(nearestIndex(199, 50, 400, 5)).toBe(1);
    expect(nearestIndex(201, 50, 400, 5)).toBe(2);
    expect(nearestIndex(-30, 50, 400, 5)).toBe(0);
    expect(nearestIndex(900, 50, 400, 5)).toBe(4);
  });
  it('has one choice for one month and none without months', () => {
    expect(nearestIndex(10, 50, 400, 1)).toBe(0);
    expect(nearestIndex(10, 50, 400, 0)).toBe(-1);
  });
});

describe('yearPage', () => {
  const months = ['2026-11', '2026-01', '2025-12', '2025-01', '2023-05'];
  it('lists years newest first and opens on the latest', () => {
    expect(yearPage(months, null)).toEqual({
      years: ['2026', '2025', '2023'],
      year: '2026',
      newer: null,
      older: '2025',
    });
  });
  it('pages to a chosen year, skipping years without months', () => {
    expect(yearPage(months, '2025')).toMatchObject({ year: '2025', newer: '2026', older: '2023' });
    expect(yearPage(months, '2023')).toMatchObject({ newer: '2025', older: null });
  });
  it('falls back to the latest year for an unknown year, and is empty without months', () => {
    expect(yearPage(months, '1999').year).toBe('2026');
    expect(yearPage([], null)).toEqual({ years: [], year: null, newer: null, older: null });
  });
});
