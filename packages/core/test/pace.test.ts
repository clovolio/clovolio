import { describe, expect, it } from 'vitest';
import { targetPace } from '../src/pace.ts';

describe('targetPace', () => {
  it('spreads what is left over the months to the target date (IDR in 100k steps)', () => {
    const p = targetPace({
      amount: '100000000',
      current: '50000000',
      month: '2026-12',
      targetMonth: '2028-12',
      unit: 'IDR',
    });
    expect(p).toMatchObject({
      monthsLeft: 24,
      perMonthNeeded: '2100000',
      reached: false,
      onPace: null,
      behindBy: null,
    });
  });
  it('says whether last month kept pace', () => {
    // From 47 jt last month: needed (100-47)/25 = 2.12 jt; gained 3 jt → on pace.
    const ok = targetPace({
      amount: '100000000',
      current: '50000000',
      previousCurrent: '47000000',
      month: '2026-12',
      targetMonth: '2028-12',
      unit: 'IDR',
    });
    expect(ok).toMatchObject({ onPace: true, behindBy: null });
    // From 49.5 jt: needed 2.02 jt; gained 0.5 jt → behind by 1.52 jt, rounded up to 100k.
    const behind = targetPace({
      amount: '100000000',
      current: '50000000',
      previousCurrent: '49500000',
      month: '2026-12',
      targetMonth: '2028-12',
      unit: 'IDR',
    });
    expect(behind).toMatchObject({ onPace: false, behindBy: '1600000' });
  });
  it('handles coins, reached targets and dates that passed', () => {
    expect(
      targetPace({
        amount: '0.05',
        current: '0.02',
        month: '2026-12',
        targetMonth: '2028-03',
        unit: 'BTC',
      }).perMonthNeeded,
    ).toBe('0.002');
    expect(
      targetPace({
        amount: '0.05',
        current: '0.06',
        month: '2026-12',
        targetMonth: '2028-03',
        unit: 'BTC',
      }),
    ).toMatchObject({ reached: true, perMonthNeeded: '0', onPace: true });
    expect(
      targetPace({
        amount: '10',
        current: '4',
        month: '2026-12',
        targetMonth: '2026-10',
        unit: 'USD',
      }),
    ).toMatchObject({ monthsLeft: 0, perMonthNeeded: '6' });
  });
});
