import { describe, expect, it } from 'vitest';
import { buyBar, buyCheck } from '../src/buy.ts';
import type { GoalSpec } from '../src/goals.ts';

const rates = { IDR: '0.0000606060606060606060606060606', USDT: '1', BTC: '90000' };
const holdings = [
  { id: 'bca', assetClass: 'cash' as const, unit: 'IDR' },
  { id: 'usdt', assetClass: 'stable' as const, unit: 'USDT' },
  { id: 'btc', assetClass: 'crypto' as const, unit: 'BTC' },
];
const snap = { values: { bca: '44000000', usdt: '1000', btc: '0.04' }, rates };
const goals: { id: string; name: string; spec: GoalSpec }[] = [
  {
    id: 'g1',
    name: 'Cash floor',
    spec: {
      kind: 'floor',
      measure: 'classes',
      classes: ['cash'],
      currency: 'IDR',
      amount: '40000000',
    },
  },
  {
    id: 'g2',
    name: 'USD stablecoin',
    spec: { kind: 'floor', measure: 'stable_usdt', classes: [], currency: 'USDT', amount: '2000' },
  },
  {
    id: 'g3',
    name: 'Bitcoin stack',
    spec: { kind: 'target', measure: 'btc', classes: [], currency: 'BTC', amount: '0.05' },
  },
];

describe('buyCheck with a gold floor', () => {
  const gold = [...holdings, { id: 'paxg', assetClass: 'gold' as const, unit: 'PAXG' }];
  const goldSnap = {
    values: { ...snap.values, paxg: '0.6' },
    rates: { ...snap.rates, PAXG: '4000' },
  };
  const goldFloor = {
    id: 'g4',
    name: 'Half an ounce',
    spec: { kind: 'floor', measure: 'gold_oz', classes: [], currency: 'XAU', amount: '0.5' },
  } as const;
  it('counts paying from a gold unit, priced through PAXG', () => {
    const r = buyCheck({
      goals: [goldFloor],
      holdings: gold,
      snapshot: goldSnap,
      paysFrom: { holdingId: 'paxg' },
      amount: '800',
      unit: 'USD',
    });
    expect(r.affected[0]).toMatchObject({ unit: 'XAU', have: '0.6', after: '0.4', breaks: true });
  });
  it('leaves it out when paying from cash', () => {
    const r = buyCheck({
      goals: [goldFloor],
      holdings: gold,
      snapshot: goldSnap,
      paysFrom: { assetClass: 'cash' },
      amount: '3000000',
      unit: 'IDR',
    });
    expect(r.affected).toEqual([]);
  });
});

describe('buyCheck', () => {
  it('stays above the floor and says what is left', () => {
    const r = buyCheck({
      goals,
      holdings,
      snapshot: snap,
      paysFrom: { assetClass: 'cash' },
      amount: '3000000',
      unit: 'IDR',
    });
    expect(r.breaks).toBe(false);
    expect(r.available).toBe('44000000');
    expect(r.affected).toEqual([
      {
        goalId: 'g1',
        name: 'Cash floor',
        unit: 'IDR',
        have: '44000000',
        floor: '40000000',
        after: '41000000',
        breaks: false,
        shortBy: null,
        surplus: '4000000',
      },
    ]);
  });
  it('breaks a floor by the amount below it', () => {
    const r = buyCheck({
      goals,
      holdings,
      snapshot: snap,
      paysFrom: { assetClass: 'cash' },
      amount: '10000000',
      unit: 'IDR',
    });
    expect(r.breaks).toBe(true);
    expect(r.affected[0]).toMatchObject({
      after: '34000000',
      breaks: true,
      shortBy: '6000000',
      surplus: '4000000',
    });
  });
  it('converts between the buy currency and the goal unit', () => {
    const r = buyCheck({
      goals,
      holdings,
      snapshot: snap,
      paysFrom: { holdingId: 'usdt' },
      amount: '16500',
      unit: 'IDR',
    });
    expect(r.affected[0]).toMatchObject({
      goalId: 'g2',
      have: '1000',
      after: '999',
      breaks: true,
      shortBy: '1001',
      surplus: '0',
    });
    expect(r.available).toBe('16500000');
  });
  it('is safe when no floor counts the money', () => {
    const r = buyCheck({
      goals,
      holdings,
      snapshot: snap,
      paysFrom: { assetClass: 'crypto' },
      amount: '1',
      unit: 'IDR',
    });
    expect(r).toMatchObject({ breaks: false, affected: [] });
    expect(() =>
      buyCheck({
        goals,
        holdings,
        snapshot: snap,
        paysFrom: { holdingId: 'nope' },
        amount: '1',
        unit: 'IDR',
      }),
    ).toThrow(/Unknown holding/);
  });
});

describe('buyCheck: BTC floors', () => {
  it('counts a BTC floor only when paying from a BTC holding', () => {
    const btcFloor = [
      {
        id: 'g4',
        name: 'Keep BTC',
        spec: {
          kind: 'floor',
          measure: 'btc',
          classes: [],
          currency: 'BTC',
          amount: '0.03',
        } as GoalSpec,
      },
    ];
    const r = buyCheck({
      goals: btcFloor,
      holdings,
      snapshot: snap,
      paysFrom: { holdingId: 'btc' },
      amount: '0.02',
      unit: 'BTC',
    });
    expect(r.affected[0]).toMatchObject({ after: '0.02', breaks: true, shortBy: '0.01' });
    expect(
      buyCheck({
        goals: btcFloor,
        holdings,
        snapshot: snap,
        paysFrom: { assetClass: 'crypto' },
        amount: '1',
        unit: 'IDR',
      }).affected,
    ).toEqual([]);
  });
});

describe('buyBar', () => {
  it('places the floor and the after-buy amount on a bar of what you have now', () => {
    expect(buyBar('10000000', '8000000', '7000000')).toEqual({ afterPct: 70, floorPct: 80 });
    expect(buyBar('10000000', '4000000', '9500000')).toEqual({ afterPct: 95, floorPct: 40 });
  });
  it('keeps both inside 0..100', () => {
    expect(buyBar('5000000', '8000000', '-1000000')).toEqual({ afterPct: 0, floorPct: 100 });
    expect(buyBar('0', '0', '0')).toEqual({ afterPct: 0, floorPct: 0 });
  });
});
