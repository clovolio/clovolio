import { describe, expect, it } from 'vitest';
import { allocation, change, snapshotTotals } from '../src/totals.ts';

const holdings = [
  { id: 'a', platformId: 'p1', assetClass: 'cash' as const, unit: 'IDR' },
  { id: 'b', platformId: 'p1', assetClass: 'stocks' as const, unit: 'USD' },
  { id: 'c', platformId: 'p2', assetClass: 'crypto' as const, unit: 'BTC' },
];
const rates = { IDR: '0.0001', USD: '1', BTC: '50000' }; // 1 USD = 10,000 IDR

describe('snapshotTotals', () => {
  it('totals by class and platform in the base currency', () => {
    const t = snapshotTotals(holdings, { a: '1000000', b: '100', c: '0.01' }, rates, 'IDR');
    expect(t.total).toBe('7000000');
    expect(t.byClass).toEqual({ cash: '1000000', stocks: '1000000', crypto: '5000000' });
    expect(t.byPlatform).toEqual({ p1: '2000000', p2: '5000000' });
  });
  it('skips values for unknown holdings', () => {
    expect(snapshotTotals(holdings, { a: '5', zz: '9' }, rates, 'IDR').total).toBe('5');
  });
});

describe('allocation', () => {
  it('lists every class with value and percent', () => {
    const rows = allocation({ cash: '1000000', stocks: '1000000', crypto: '5000000' });
    expect(rows).toHaveLength(7);
    expect(rows.find((r) => r.assetClass === 'crypto')).toEqual({
      assetClass: 'crypto',
      value: '5000000',
      pct: 71,
    });
    expect(rows.find((r) => r.assetClass === 'gold')).toEqual({
      assetClass: 'gold',
      value: '0',
      pct: 0,
    });
    expect(allocation({}).every((r) => r.pct === 0)).toBe(true);
  });
});

describe('change', () => {
  it('computes absolute and percent change', () => {
    expect(change('110', '100')).toEqual({ abs: '10', pct: '10' });
    expect(change('90', '120')).toEqual({ abs: '-30', pct: '-25' });
    expect(change('100', '300')).toEqual({ abs: '-200', pct: '-66.7' });
    expect(change('5', '0')).toEqual({ abs: '5', pct: null });
    expect(change('5', null)).toBeNull();
  });
});
