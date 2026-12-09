import { describe, expect, it } from 'vitest';
import { classifyMoves, realignOptions } from '../src/realign.ts';
import type { GoalSpec } from '../src/goals.ts';

// 1 USD = 16,500 IDR
const rates = { IDR: '0.0000606060606060606060606060606', BTC: '90000', USDT: '1' };
const holdings = [
  { id: 'bca', assetClass: 'cash' as const, unit: 'IDR', label: 'BCA · Tahapan' },
  { id: 'us', assetClass: 'stocks' as const, unit: 'IDR', label: 'Pluang · US stocks' },
  { id: 'gold', assetClass: 'gold' as const, unit: 'IDR', label: 'Pluang · Gold' },
  { id: 'btc', assetClass: 'crypto' as const, unit: 'BTC', label: 'Binance · BTC' },
];
const values = { bca: '31000000', us: '7000000', gold: '5000000', btc: '0.01' };
const cashFloor: GoalSpec = {
  kind: 'floor',
  measure: 'classes',
  classes: ['cash'],
  currency: 'IDR',
  amount: '40000000',
};

describe('realignOptions', () => {
  it('offers move, save over N months and lower for a broken floor', () => {
    const o = realignOptions({
      goal: cashFloor,
      current: '31000000',
      holdings,
      values,
      rates,
      base: 'IDR',
      month: '2026-12',
    });
    expect(o.gap).toBe('9000000');
    expect(o.move).toEqual({ amount: '9000000', holdingId: 'btc', holdingBaseValue: '14850000' });
    expect(o.save).toEqual({ months: 3, perMonth: '3000000', backBy: '2027-03' });
    expect(o.lower).toEqual({ newAmount: '31000000' });
  });

  it('rounds the monthly amount up to a 100k step for IDR and honours N (1-12)', () => {
    const o = realignOptions({
      goal: { ...cashFloor, amount: '40100000' },
      current: '31000000',
      holdings,
      values,
      rates,
      base: 'IDR',
      month: '2026-12',
      months: 7,
    });
    expect(o.save).toEqual({ months: 7, perMonth: '1300000', backBy: '2027-07' });
    expect(() =>
      realignOptions({
        goal: cashFloor,
        current: '1',
        holdings,
        values,
        rates,
        base: 'IDR',
        month: '2026-12',
        months: 13,
      }),
    ).toThrow(RangeError);
    expect(() =>
      realignOptions({
        goal: cashFloor,
        current: '1',
        holdings,
        values,
        rates,
        base: 'IDR',
        month: '2026-12',
        months: 0,
      }),
    ).toThrow(RangeError);
  });

  it('works in the goal unit for BTC and USDT goals', () => {
    const btc: GoalSpec = {
      kind: 'floor',
      measure: 'btc',
      classes: [],
      currency: 'BTC',
      amount: '0.05',
    };
    const o = realignOptions({
      goal: btc,
      current: '0.01',
      holdings,
      values,
      rates,
      base: 'IDR',
      month: '2026-12',
    });
    expect(o.gap).toBe('0.04');
    expect(o.save.perMonth).toBe('0.01333334');
    expect(o.move.holdingId).toBe('bca'); // largest holding that is not BTC
  });

  it('has no move source when nothing outside the goal holds money', () => {
    const o = realignOptions({
      goal: cashFloor,
      current: '31000000',
      holdings: holdings.slice(0, 1),
      values,
      rates,
      base: 'IDR',
      month: '2026-12',
    });
    expect(o.move).toEqual({ amount: '9000000', holdingId: null, holdingBaseValue: null });
  });

  it('takes N from a target date when there is one', () => {
    const target: GoalSpec = { ...cashFloor, kind: 'target' };
    const o = realignOptions({
      goal: target,
      current: '31000000',
      holdings,
      values,
      rates,
      base: 'IDR',
      month: '2026-12',
      targetMonth: '2027-06',
    });
    expect(o.save.months).toBe(6);
  });
});

describe('classifyMoves', () => {
  const all = [
    { id: 'bca', assetClass: 'cash' as const, unit: 'IDR' },
    { id: 'rdpu', assetClass: 'cash' as const, unit: 'IDR' },
    { id: 'eth', assetClass: 'crypto' as const, unit: 'BTC' },
  ];
  it('splits new money from moves and says whether goals by class are affected', () => {
    const r = classifyMoves(
      [
        { holdingId: 'rdpu', source: 'bca', baseValue: '5000000' },
        { holdingId: 'eth', source: 'new_money', baseValue: '2000000' },
      ],
      all,
    );
    expect(r).toEqual({
      newMoney: '2000000',
      moved: '5000000',
      items: [
        { holdingId: 'rdpu', source: 'bca', effect: 'same_class' },
        { holdingId: 'eth', source: 'new_money', effect: 'new_money' },
      ],
    });
    const cross = classifyMoves([{ holdingId: 'eth', source: 'bca', baseValue: '1' }], all);
    expect(cross.items[0]!.effect).toBe('cross_class');
  });
  it('rejects a move from the holding itself or an unknown one', () => {
    expect(() => classifyMoves([{ holdingId: 'eth', source: 'eth', baseValue: '1' }], all)).toThrow(
      /itself/,
    );
    expect(() =>
      classifyMoves([{ holdingId: 'eth', source: 'nope', baseValue: '1' }], all),
    ).toThrow(/Unknown/);
  });
});

describe('realignOptions edge cases', () => {
  it('skips holdings without a rate or with nothing in them', () => {
    const hs = [
      { id: 'eth', assetClass: 'crypto' as const, unit: 'ETH' },
      { id: 'zero', assetClass: 'stocks' as const, unit: 'IDR' },
    ];
    const o = realignOptions({
      goal: cashFloor,
      current: '50000000',
      holdings: hs,
      values: { eth: '1', zero: '0' },
      rates,
      base: 'IDR',
      month: '2026-12',
    });
    expect(o.move.holdingId).toBeNull();
    expect(o.gap).toBe('0');
  });
  it('rethrows unexpected errors', () => {
    const hs = [{ id: 'x', assetClass: 'stocks' as const, unit: 'IDR' }];
    expect(() =>
      realignOptions({
        goal: cashFloor,
        current: '1',
        holdings: hs,
        values: { x: 'oops' },
        rates,
        base: 'IDR',
        month: '2026-12',
      }),
    ).toThrow(TypeError);
  });
});

describe('more realign cases', () => {
  it('moves into a stablecoin floor from a non-stable holding', () => {
    const goal: GoalSpec = {
      kind: 'floor',
      measure: 'stable_usdt',
      classes: [],
      currency: 'USDT',
      amount: '2000',
    };
    const hs = [...holdings, { id: 'usdt', assetClass: 'stable' as const, unit: 'USDT' }];
    const o = realignOptions({
      goal,
      current: '1000',
      holdings: hs,
      values: { ...values, usdt: '1000' },
      rates,
      base: 'IDR',
      month: '2026-12',
    });
    expect(o.move.holdingId).toBe('bca');
    expect(o.save.perMonth).toBe('333.34');
  });
  it('moves into a gold floor (troy ounces) from a holding that is not a gold unit', () => {
    const goal: GoalSpec = {
      kind: 'floor',
      measure: 'gold_oz',
      classes: [],
      currency: 'XAU',
      amount: '1',
    };
    const hs = [...holdings, { id: 'paxg', assetClass: 'gold' as const, unit: 'PAXG' }];
    const o = realignOptions({
      goal,
      current: '0.5',
      holdings: hs,
      values: { ...values, paxg: '0.5' },
      rates: { ...rates, PAXG: '4000' },
      base: 'IDR',
      month: '2026-12',
    });
    // The gold held in rupiah at Pluang is not a gold unit, so it can be moved in.
    expect(o.move.holdingId).toBe('bca');
    expect(o.save.perMonth).toBe('0.1667');
  });
  it('names the unknown destination holding', () => {
    expect(() =>
      classifyMoves(
        [{ holdingId: 'ghost', source: 'bca', baseValue: '1' }],
        [{ id: 'bca', assetClass: 'cash', unit: 'IDR' }],
      ),
    ).toThrow(/ghost/);
  });
});

describe('savePlan', () => {
  it('matches realignOptions for any N', async () => {
    const { savePlan } = await import('../src/realign.ts');
    expect(savePlan('4000000', 'IDR', '2026-12', 3)).toEqual({
      months: 3,
      perMonth: '1400000',
      backBy: '2027-03',
    });
    expect(savePlan('0.04', 'BTC', '2026-12', 3)).toEqual({
      months: 3,
      perMonth: '0.01333334',
      backBy: '2027-03',
    });
    expect(() => savePlan('1', 'IDR', '2026-12', 0)).toThrow(RangeError);
  });
});
