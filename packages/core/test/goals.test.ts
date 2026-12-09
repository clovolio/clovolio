import { describe, expect, it } from 'vitest';
import {
  type GoalSpec,
  type HoldingRef,
  coachState,
  evaluateGoal,
  goalUnit,
  measure,
} from '../src/goals.ts';

const holdings: HoldingRef[] = [
  { id: 'bca', assetClass: 'cash', unit: 'IDR' },
  { id: 'jago', assetClass: 'cash', unit: 'IDR' },
  { id: 'usdt', assetClass: 'stable', unit: 'USDT' },
  { id: 'usdc', assetClass: 'stable', unit: 'USDC' },
  { id: 'btc1', assetClass: 'crypto', unit: 'BTC' },
  { id: 'btc2', assetClass: 'crypto', unit: 'BTC' },
  { id: 'paxg', assetClass: 'gold', unit: 'PAXG' },
];
const rates = {
  IDR: '0.0000606060606060606060606',
  USDT: '1',
  USDC: '1',
  BTC: '90000',
  PAXG: '4000',
};
const snap = {
  values: {
    bca: '21000000',
    jago: '10000000',
    usdt: '1500',
    usdc: '500',
    btc1: '0.016',
    btc2: '0.03',
    paxg: '0',
  },
  rates,
};

const floor = (o: Partial<GoalSpec> = {}): GoalSpec => ({
  kind: 'floor',
  measure: 'classes',
  classes: ['cash'],
  currency: 'IDR',
  amount: '40000000',
  ...o,
});

describe('measure', () => {
  it('sums one or more classes in the goal currency', () => {
    expect(measure(floor(), holdings, snap)).toBe('31000000');
    const both = measure(floor({ classes: ['cash', 'stable'] }), holdings, snap);
    expect(both.startsWith('64000000')).toBe(true); // 31 jt + 2000 USD * 16500
  });
  it('counts BTC in BTC units', () => {
    expect(measure(floor({ measure: 'btc', classes: [], currency: 'BTC' }), holdings, snap)).toBe(
      '0.046',
    );
  });
  it('counts stablecoins in USDT', () => {
    expect(
      measure(floor({ measure: 'stable_usdt', classes: [], currency: 'USDT' }), holdings, snap),
    ).toBe('2000');
  });
  it('counts gold by weight in troy ounces, whatever the class', () => {
    const gold: HoldingRef[] = [
      { id: 'paxg', assetClass: 'gold', unit: 'PAXG' },
      { id: 'xaut', assetClass: 'crypto', unit: 'XAUT' },
      { id: 'bar', assetClass: 'gold', unit: 'GOLDG' },
      { id: 'oz', assetClass: 'gold', unit: 'XAU' },
      { id: 'btc', assetClass: 'crypto', unit: 'BTC' },
    ];
    const s = {
      values: { paxg: '0.3', xaut: '0.2', bar: '31.1034768', oz: '0.5', btc: '1' },
      rates: {},
    };
    const g = floor({ measure: 'gold_oz', classes: [], currency: 'XAU', amount: '1' });
    expect(measure(g, gold, s)).toBe('2');
    expect(evaluateGoal({ ...g, kind: 'target' }, gold, s).status).toBe('reached');
  });
  it('ignores holdings not in the snapshot', () => {
    expect(
      measure(floor(), [...holdings, { id: 'gone', assetClass: 'cash', unit: 'IDR' }], snap),
    ).toBe('31000000');
  });
  it('knows the goal unit', () => {
    expect(goalUnit(floor())).toBe('IDR');
    expect(goalUnit(floor({ measure: 'btc' }))).toBe('BTC');
    expect(goalUnit(floor({ measure: 'stable_usdt' }))).toBe('USDT');
    expect(goalUnit(floor({ measure: 'gold_oz' }))).toBe('XAU');
  });
});

describe('evaluateGoal', () => {
  it('reports a broken floor', () => {
    const e = evaluateGoal(floor(), holdings, snap);
    expect(e).toMatchObject({
      status: 'below_floor',
      ok: false,
      broken: true,
      pct: 78,
      shortBy: '9000000',
      freeAboveFloor: null,
    });
    expect(e.current).toBe('31000000');
    expect(e.unit).toBe('IDR');
  });
  it('reports a safe floor with money free above it', () => {
    const e = evaluateGoal(floor({ amount: '30000000' }), holdings, snap);
    expect(e).toMatchObject({
      status: 'safe',
      ok: true,
      broken: false,
      pct: 100,
      freeAboveFloor: '1000000',
      shortBy: null,
    });
  });
  it('reports a target in progress and reached', () => {
    const t = evaluateGoal(
      floor({ kind: 'target', measure: 'btc', currency: 'BTC', amount: '0.05' }),
      holdings,
      snap,
    );
    expect(t).toMatchObject({
      status: 'in_progress',
      ok: false,
      broken: false,
      pct: 92,
      toGo: '0.004',
    });
    const r = evaluateGoal(
      floor({ kind: 'target', measure: 'btc', currency: 'BTC', amount: '0.04' }),
      holdings,
      snap,
    );
    expect(r).toMatchObject({ status: 'reached', ok: true, toGo: null });
  });
  it('has no data before the first check-in', () => {
    const e = evaluateGoal(floor(), holdings, null);
    expect(e).toMatchObject({ status: 'no_data', current: '0', pct: 0, ok: false, broken: false });
  });
});

describe('coachState', () => {
  const ev = (name: string, kind: 'floor' | 'target', status: string) =>
    ({ name, kind, status }) as never;
  it('names the first broken floor', () => {
    expect(
      coachState([ev('Cash floor', 'floor', 'safe'), ev('USD stable', 'floor', 'below_floor')]),
    ).toEqual({
      kind: 'floor_broken',
      goalName: 'USD stable',
    });
  });
  it('says all floors are safe, or explains missing data and goals', () => {
    expect(
      coachState([ev('Cash floor', 'floor', 'safe'), ev('BTC', 'target', 'in_progress')]),
    ).toEqual({ kind: 'all_safe' });
    expect(coachState([ev('Cash floor', 'floor', 'no_data')])).toEqual({ kind: 'no_data' });
    expect(coachState([])).toEqual({ kind: 'no_goals' });
  });
});
