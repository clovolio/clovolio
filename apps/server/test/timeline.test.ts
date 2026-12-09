import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';
import { getSnapshot, savedSnapshots } from '../src/modules/checkins/repo.ts';

let t: TestApp;
let api: Api;
let householdId: string;
let cash: string;
let goal: string;

beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
  const bank = (await api('POST', '/platforms', { name: 'Bank', kind: 'bank' })).json().id;
  cash = (await api('POST', `/platforms/${bank}/holdings`, { name: 'Savings', unit: 'IDR' })).json()
    .id;
  goal = (
    await api('POST', '/goals', {
      name: 'Cash floor',
      kind: 'floor',
      measure: 'classes',
      classes: ['cash'],
      currency: 'IDR',
      amount: '10000000',
    })
  ).json().id;
  for (const [m, v] of [
    ['2026-10', '50000000'],
    ['2026-11', '30000000'],
    ['2026-12', '40000000'],
  ] as const) {
    await api('PUT', `/checkins/${m}/draft`, { values: { [cash]: v }, rates: {} });
    expect((await api('POST', `/checkins/${m}/save`, { version: 1 })).statusCode).toBe(200);
  }
});
afterEach(async () => t.close());

describe('life events', () => {
  it('adds, edits and deletes events: a name and a month, not in the future', async () => {
    expect(
      (await api('POST', '/life-events', { month: '2027-01', name: 'X' })).json().error.code,
    ).toBe('future_month');
    const id = (await api('POST', '/life-events', { month: '2026-11', name: 'Haji' })).json().id;
    expect(
      (await api('PATCH', `/life-events/${id}`, { version: 1, name: 'Daftar Haji' })).statusCode,
    ).toBe(200);
    expect((await api('PATCH', `/life-events/${id}`, { version: 1, name: 'x' })).statusCode).toBe(
      409,
    );
    expect((await api('GET', '/life-events')).json().items).toEqual([
      { id, month: '2026-11', name: 'Daftar Haji', version: 2 },
    ]);
    const tl = (await api('GET', '/timeline')).json();
    expect(tl.bars[1].events).toEqual([{ id, month: '2026-11', name: 'Daftar Haji' }]);
    expect((await api('DELETE', `/life-events/${id}`)).statusCode).toBe(200);
    expect((await api('DELETE', `/life-events/${id}`)).statusCode).toBe(404);
    const viewer = await viewerClient(t, householdId);
    expect((await viewer('POST', '/life-events', { month: '2026-11', name: 'X' })).statusCode).toBe(
      403,
    );
  });
});

describe('savedSnapshots', () => {
  it('loads every saved month in one go, the same as one by one, without drafts', async () => {
    const d = await api('PUT', '/checkins/2026-09/draft', { values: { [cash]: '1' }, rates: {} });
    expect(d.statusCode, d.body).toBe(200);
    const all = await savedSnapshots(t.db.db, householdId);
    expect(all.map((s) => s.month)).toEqual(['2026-10', '2026-11', '2026-12']);
    for (const s of all) expect(s).toEqual(await getSnapshot(t.db.db, householdId, s.month));
  });
});
describe('timeline', () => {
  it('stacks illiquid assets on liquid money, shows life events as pins, marks lowered floors', async () => {
    await api('POST', '/life-events', { month: '2026-11', name: 'Haji deposit' });
    await api('POST', '/assets', {
      name: 'House',
      kind: 'property',
      currency: 'IDR',
      ratePct: '0',
      acquiredMonth: '2026-07',
      value: '100000000',
    });
    await api('POST', '/assets', {
      name: 'Car',
      kind: 'vehicle',
      currency: 'IDR',
      ratePct: '0',
      acquiredMonth: '2026-11',
      value: '50000000',
    });
    await api('PATCH', `/goals/${goal}`, {
      version: 1,
      amount: '8000000',
      reason: 'Building the house this year.',
    });
    const tl = (await api('GET', '/timeline')).json();
    expect(
      tl.bars.map((b: { month: string; liquid: string; illiquid: string }) => [
        b.month,
        b.liquid,
        b.illiquid,
      ]),
    ).toEqual([
      ['2026-10', '50000000', '100000000'],
      ['2026-11', '30000000', '150000000'],
      ['2026-12', '40000000', '150000000'],
    ]);
    expect(tl).toMatchObject({ illiquidLatest: '150000000', max: '190000000' });
    // The Haji deposit is a pin, not part of any line.
    expect(tl.bars[1].events).toMatchObject([{ name: 'Haji deposit' }]);
    expect(tl.bars[2].lowered).toEqual([
      { month: '2026-12', goalName: 'Cash floor', from: '10000000', to: '8000000' },
    ]);
    const s = (await api('GET', '/summary')).json();
    expect(s).toMatchObject({ illiquidTotal: '150000000', illiquidCount: 2 });
  });
});

describe('goal history and target dates', () => {
  it('keeps every change to amount, date and classes with the month and reason', async () => {
    await api('PATCH', `/goals/${goal}`, {
      version: 1,
      amount: '12000000',
      classes: ['cash', 'stable'],
      reason: 'Bigger buffer',
    });
    await api('PATCH', `/goals/${goal}`, { version: 2, name: 'Renamed only' });
    const h = (await api('GET', `/goals/${goal}/history`)).json().items;
    expect(h.map((x: { field: string }) => x.field).sort()).toEqual(['amount', 'classes']);
    expect(h.find((x: { field: string }) => x.field === 'amount')).toMatchObject({
      month: '2026-12',
      oldValue: '10000000',
      newValue: '12000000',
      reason: 'Bigger buffer',
    });
    expect(h.find((x: { field: string }) => x.field === 'classes')).toMatchObject({
      oldValue: 'cash',
      newValue: 'cash,stable',
    });
    expect((await api('GET', '/goals/nope/history')).statusCode).toBe(404);
  });

  it('shows the monthly amount needed and whether last month kept pace', async () => {
    const id = (
      await api('POST', '/goals', {
        name: 'House',
        kind: 'target',
        measure: 'classes',
        classes: ['cash'],
        currency: 'IDR',
        amount: '100000000',
        targetMonth: '2028-12',
      })
    ).json().id;
    const g = (await api('GET', '/goals')).json().items.find((x: { id: string }) => x.id === id);
    // Dec 40 jt vs Nov 30 jt: gained 10 jt; needed (100-30)/25 = 2.8 jt → on pace. Left 60 jt / 24 months.
    expect(g.pace).toEqual({
      monthsLeft: 24,
      perMonthNeeded: '2500000',
      reached: false,
      onPace: true,
      behindBy: null,
    });
    await api('PATCH', `/goals/${id}`, { version: 1, targetMonth: '2027-06' });
    const h = (await api('GET', `/goals/${id}/history`)).json().items;
    expect(h[0]).toMatchObject({ field: 'target_month', oldValue: '2028-12', newValue: '2027-06' });
    expect((await api('GET', '/goals')).json().items[0].pace).toBeNull();
  });
});
