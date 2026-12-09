import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let householdId: string;
beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
});
afterEach(async () => t.close());

async function platform(name: string, kind = 'bank') {
  const r = await api('POST', '/platforms', { name, kind });
  expect(r.statusCode).toBe(201);
  return r.json().id as string;
}
async function holding(platformId: string, body: Record<string, unknown>) {
  const r = await api('POST', `/platforms/${platformId}/holdings`, body);
  expect(r.statusCode, r.body).toBe(201);
  return r.json().id as string;
}

describe('platforms and holdings', () => {
  it('creates, lists, renames, closes and reopens', async () => {
    const bca = await platform('BCA');
    const h = await holding(bca, { name: 'Tahapan savings', unit: 'IDR' });
    const list = (await api('GET', '/platforms')).json();
    expect(list.baseCurrency).toBe('IDR');
    expect(list.items[0]).toMatchObject({
      name: 'BCA',
      kind: 'bank',
      source: 'manual',
      status: 'open',
      version: 1,
    });
    expect(list.items[0].holdings[0]).toMatchObject({
      id: h,
      assetClass: 'cash',
      unit: 'IDR',
      status: 'open',
      createdMonth: '2026-12',
      amount: null,
    });
    expect(
      (
        await api('PATCH', `/platforms/${bca}`, {
          version: 1,
          name: 'BCA Tahapan',
          status: 'closed',
        })
      ).statusCode,
    ).toBe(200);
    const stale = await api('PATCH', `/platforms/${bca}`, { version: 1, status: 'open' });
    expect(stale.statusCode).toBe(409);
    expect(
      (await api('PATCH', `/platforms/${bca}`, { version: 2, status: 'open' })).statusCode,
    ).toBe(200);
  });

  it('suggests a class from the unit and marks holdings sold', async () => {
    const bn = await platform('Binance', 'exchange');
    const btc = await holding(bn, { name: 'BTC', unit: 'BTC' });
    await holding(bn, { name: 'USDT', unit: 'USDT' });
    await holding(bn, { name: 'PAXG', unit: 'PAXG' });
    await holding(bn, {
      name: 'NVDA (tokenized)',
      unit: 'USD',
      assetClass: 'stocks',
      tag: 'tokenized',
    });
    const hs = (await api('GET', '/platforms')).json().items[0].holdings;
    expect(hs.map((x: { assetClass: string }) => x.assetClass)).toEqual([
      'crypto',
      'stable',
      'gold',
      'stocks',
    ]);
    expect(hs[3].tag).toBe('tokenized');
    expect(
      (await api('PATCH', `/holdings/${btc}`, { version: 1, status: 'sold' })).statusCode,
    ).toBe(200);
    expect((await api('PATCH', `/holdings/${btc}`, { version: 1, name: 'x' })).statusCode).toBe(
      409,
    );
  });

  it('validates input', async () => {
    const bca = await platform('BCA');
    expect((await api('POST', '/platforms', { name: 'X', kind: 'casino' })).statusCode).toBe(400);
    expect(
      (await api('POST', '/platforms', { name: 'X', kind: 'bank', source: 'binance_api' })).json()
        .error.code,
    ).toBe('unknown_source');
    expect(
      (await api('POST', `/platforms/${bca}/holdings`, { name: 'X', unit: 'DOGE' })).statusCode,
    ).toBe(400);
    expect(
      (await api('POST', `/platforms/nope/holdings`, { name: 'X', unit: 'IDR' })).statusCode,
    ).toBe(404);
    await api('PATCH', `/platforms/${bca}`, { version: 1, status: 'closed' });
    expect(
      (await api('POST', `/platforms/${bca}/holdings`, { name: 'X', unit: 'IDR' })).json().error
        .code,
    ).toBe('platform_closed');
  });

  it('blocks viewers from writing and requires login to read', async () => {
    const viewer = await viewerClient(t, householdId);
    // Accounts are owner-only: viewers see goals, timeline and totals.
    expect((await viewer('GET', '/platforms')).statusCode).toBe(403);
    expect((await viewer('POST', '/platforms', { name: 'X', kind: 'bank' })).statusCode).toBe(403);
    const anon = (await import('./helpers.ts')).client(t.app);
    expect((await anon('GET', '/platforms')).statusCode).toBe(401);
  });
});

describe('check-in, goals and summary', () => {
  let ids: { bca: string; jago: string; usdt: string; btc: string };
  beforeEach(async () => {
    const bca = await platform('BCA');
    const bn = await platform('Binance', 'exchange');
    ids = {
      bca: await holding(bca, { name: 'Tahapan', unit: 'IDR' }),
      jago: await holding(bca, { name: 'Pocket', unit: 'IDR' }),
      usdt: await holding(bn, { name: 'USDT', unit: 'USDT' }),
      btc: await holding(bn, { name: 'BTC', unit: 'BTC' }),
    };
  });

  // 1 USD = 16,500 IDR; 1 USDT = 1 USD; 1 BTC = 90,000 USD
  const rates = { IDR: '0.0000606060606060606060606060606', USDT: '1', BTC: '90000' };

  it('allows past months (backfilled) but not future ones', async () => {
    expect(
      (await api('PUT', '/checkins/2027-01/draft', { values: {}, rates: {} })).json().error.code,
    ).toBe('future_month');
    expect((await api('PUT', '/checkins/2026-11/draft', { values: {}, rates: {} })).json()).toEqual(
      { month: '2026-11', status: 'draft', version: 1 },
    );
    expect((await api('GET', '/checkins/2026-11')).json().origin).toBe('backfilled');
    expect(
      (await api('PUT', '/checkins/2026-13/draft', { values: {}, rates: {} })).statusCode,
    ).toBe(400);
  });

  it('drafts, needs rates, saves, and then refuses changes', async () => {
    const form = (await api('GET', '/checkins/2026-12/form')).json();
    expect(form).toMatchObject({
      month: '2026-12',
      currentMonth: '2026-12',
      baseCurrency: 'IDR',
      checkin: null,
      previous: null,
    });
    expect(form.platforms).toHaveLength(2);

    const values = {
      [ids.bca]: '21000000',
      [ids.jago]: '10000000',
      [ids.usdt]: '1500',
      [ids.btc]: '0.046',
    };
    const d1 = await api('PUT', '/checkins/2026-12/draft', {
      values,
      rates: {},
      note: 'Year-end bonus came in',
    });
    expect(d1.json()).toEqual({ month: '2026-12', status: 'draft', version: 1 });
    const missing = await api('POST', '/checkins/2026-12/save', { version: 1 });
    expect(missing.statusCode).toBe(400);
    expect(missing.json().error).toMatchObject({
      code: 'missing_rates',
      details: { units: ['BTC', 'IDR', 'USDT'] },
    });

    expect(
      (await api('PUT', '/checkins/2026-12/draft', { version: 7, values, rates })).statusCode,
    ).toBe(409);
    expect(
      (
        await api('PUT', '/checkins/2026-12/draft', {
          version: 1,
          values,
          rates,
          note: 'Year-end bonus came in',
        })
      ).json().version,
    ).toBe(2);
    const saved = await api('POST', '/checkins/2026-12/save', { version: 2 });
    expect(saved.json()).toEqual({ month: '2026-12', status: 'saved', version: 3 });
    expect(
      (await api('PUT', '/checkins/2026-12/draft', { version: 3, values, rates })).json().error
        .code,
    ).toBe('already_saved');

    const got = (await api('GET', '/checkins/2026-12')).json();
    expect(got).toMatchObject({
      month: '2026-12',
      status: 'saved',
      origin: 'live',
      note: 'Year-end bonus came in',
      values,
    });
    expect(got.rateSources).toEqual({ BTC: 'manual', IDR: 'manual', USDT: 'manual' });
    // 31 jt + 1500*16500 + 0.046*90000*16500 = 31,000,000 + 24,750,000 + 68,310,000
    expect(got.total.startsWith('124060000')).toBe(true);

    const list = (await api('GET', '/checkins?limit=10')).json();
    expect(list.items).toHaveLength(1);
    expect(list.nextCursor).toBeNull();
  });

  it('rejects bad amounts and holdings that are sold or unknown', async () => {
    const bad = await api('PUT', '/checkins/2026-12/draft', {
      values: { [ids.bca]: '1.5', [ids.usdt]: '-1', nope: '1' },
      rates: { XYZ: '1' },
    });
    expect(bad.statusCode).toBe(400);
    const codes = bad
      .json()
      .error.details.map((d: { code: string }) => d.code)
      .sort();
    expect(codes).toEqual([
      'invalid_amount',
      'too_many_decimals',
      'unknown_holding',
      'unknown_unit',
    ]);
    await api('PATCH', `/holdings/${ids.btc}`, { version: 1, status: 'sold' });
    expect(
      (await api('PUT', '/checkins/2026-12/draft', { values: { [ids.btc]: '1' }, rates: {} }))
        .statusCode,
    ).toBe(400);
  });

  it('saves without rates when everything is in the base currency', async () => {
    await api('PUT', '/checkins/2026-12/draft', {
      values: { [ids.bca]: '5000000', [ids.usdt]: '0' },
      rates: {},
    });
    expect((await api('POST', '/checkins/2026-12/save', { version: 1 })).statusCode).toBe(200);
  });

  it('evaluates goals against the latest saved check-in', async () => {
    const floor = await api('POST', '/goals', {
      name: 'Cash floor',
      kind: 'floor',
      measure: 'classes',
      classes: ['cash'],
      currency: 'IDR',
      amount: '40000000',
    });
    expect(floor.statusCode).toBe(201);
    await api('POST', '/goals', {
      name: 'Bitcoin stack',
      kind: 'target',
      measure: 'btc',
      amount: '0.05',
    });
    await api('POST', '/goals', {
      name: 'Emergency fund',
      kind: 'floor',
      measure: 'classes',
      classes: ['cash', 'stable'],
      currency: 'IDR',
      amount: '50000000',
    });

    let goals = (await api('GET', '/goals')).json();
    expect(goals.coach).toEqual({ kind: 'no_data' });
    expect(goals.items[1]).toMatchObject({
      measure: 'btc',
      currency: 'BTC',
      evaluation: { status: 'no_data' },
    });

    await api('PUT', '/checkins/2026-12/draft', {
      values: {
        [ids.bca]: '21000000',
        [ids.jago]: '10000000',
        [ids.usdt]: '1500',
        [ids.btc]: '0.046',
      },
      rates,
    });
    const blocked = await api('POST', '/checkins/2026-12/save', { version: 1 });
    expect(blocked.json().error).toMatchObject({
      code: 'realign_required',
      details: { goalIds: [goals.items[0].id] },
    });
    const saved = await api('POST', '/checkins/2026-12/save', {
      version: 1,
      plans: [{ goalId: goals.items[0].id, option: 'save', note: 'Paid the roof from cash.' }],
    });
    expect(saved.statusCode).toBe(200);

    goals = (await api('GET', '/goals')).json();
    expect(goals.items[0].plan).toMatchObject({
      month: '2026-12',
      option: 'save',
      details: { perMonth: '3000000', months: 3, backBy: '2027-03' },
    });
    expect(goals.items[0].lesson).toEqual({ month: '2026-12', text: 'Paid the roof from cash.' });
    expect(goals.latestMonth).toBe('2026-12');
    expect(goals.coach).toEqual({ kind: 'floor_broken', goalName: 'Cash floor' });
    const [cash, btc, emergency] = goals.items;
    expect(cash.evaluation).toMatchObject({
      status: 'below_floor',
      current: '31000000',
      shortBy: '9000000',
      pct: 78,
    });
    expect(btc.evaluation).toMatchObject({
      status: 'in_progress',
      current: '0.046',
      toGo: '0.004',
      pct: 92,
    });
    expect(emergency.classes).toEqual(['cash', 'stable']);
    expect(emergency.evaluation.status).toBe('safe');

    expect(
      (await api('PATCH', `/goals/${cash.id}`, { version: 1, amount: '30000000' })).statusCode,
    ).toBe(200);
    expect((await api('PATCH', `/goals/${cash.id}`, { version: 1, amount: '1' })).statusCode).toBe(
      409,
    );
    goals = (await api('GET', '/goals')).json();
    expect(goals.items[0].evaluation).toMatchObject({ status: 'safe', freeAboveFloor: '1000000' });
    expect(goals.coach).toEqual({ kind: 'all_safe' });

    expect((await api('DELETE', `/goals/${cash.id}?version=2`)).statusCode).toBe(200);
    expect((await api('GET', '/goals')).json().items).toHaveLength(2);
  });

  it('validates goals', async () => {
    const base = { name: 'G', kind: 'floor', measure: 'classes', currency: 'IDR', amount: '1' };
    expect((await api('POST', '/goals', { ...base, classes: [] })).json().error.code).toBe(
      'classes_required',
    );
    expect(
      (await api('POST', '/goals', { ...base, classes: ['cash'], currency: 'BTC' })).json().error
        .code,
    ).toBe('invalid_currency');
    expect(
      (await api('POST', '/goals', { ...base, classes: ['cash'], amount: '0' })).json().error.code,
    ).toBe('invalid_amount');
    expect(
      (await api('POST', '/goals', { ...base, classes: ['cash'], amount: '1,000' })).json().error
        .code,
    ).toBe('invalid_amount');
    expect(
      (await api('POST', '/goals', { ...base, classes: ['cash'], targetMonth: '2028-03' })).json()
        .error.code,
    ).toBe('floor_has_no_date');
    expect(
      (
        await api('POST', '/goals', {
          ...base,
          kind: 'target',
          classes: ['cash'],
          targetMonth: '2028-03',
        })
      ).statusCode,
    ).toBe(201);
    expect((await api('PATCH', '/goals/nope', { version: 1, name: 'x' })).statusCode).toBe(404);
  });

  it('summarizes the latest month and change vs the previous one', async () => {
    let s = (await api('GET', '/summary')).json();
    expect(s).toMatchObject({
      baseCurrency: 'IDR',
      currentMonth: '2026-12',
      latestMonth: null,
      due: true,
      total: null,
      change: null,
      allocation: [],
    });

    // Seed a saved November directly.
    const now = new Date().toISOString();
    await t.db.db
      .insertInto('checkins')
      .values({
        id: 'nov',
        household_id: householdId,
        month: '2026-11',
        note: null,
        status: 'saved',
        origin: 'live',
        saved_at: now,
        created_at: now,
        updated_at: now,
      })
      .execute();
    await t.db.db
      .insertInto('checkin_values')
      .values({
        checkin_id: 'nov',
        holding_id: ids.bca,
        amount: '20000000',
        household_id: householdId,
        created_at: now,
        updated_at: now,
      })
      .execute();

    await api('PUT', '/checkins/2026-12/draft', { values: { [ids.bca]: '25000000' }, rates: {} });
    await api('POST', '/checkins/2026-12/save', { version: 1 });
    s = (await api('GET', '/summary')).json();
    expect(s).toMatchObject({
      latestMonth: '2026-12',
      due: false,
      total: '25000000',
      change: { abs: '5000000', pct: '25' },
    });
    expect(s.allocation.find((a: { assetClass: string }) => a.assetClass === 'cash')).toEqual({
      assetClass: 'cash',
      value: '25000000',
      pct: 100,
    });

    const form = (await api('GET', '/checkins/2026-12/form')).json();
    expect(form.previous).toMatchObject({ month: '2026-11', values: { [ids.bca]: '20000000' } });
    const plats = (await api('GET', '/platforms')).json();
    expect(plats.items[0].holdings[0]).toMatchObject({ amount: '25000000', baseValue: '25000000' });
  });
});

describe('gold goals', () => {
  it('counts PAXG, XAUT and gold grams by weight in troy ounces', async () => {
    const ex = await platform('Exchange', 'exchange');
    const paxg = await holding(ex, { name: 'PAXG', unit: 'PAXG', assetClass: 'gold' });
    const xaut = await holding(ex, { name: 'XAUT', unit: 'XAUT', assetClass: 'gold' });
    const bar = await holding(ex, { name: 'Antam', unit: 'GOLDG', assetClass: 'gold' });
    const g = await api('POST', '/goals', {
      name: 'Two ounces',
      kind: 'target',
      measure: 'gold_oz',
      amount: '2',
    });
    expect(g.statusCode, g.body).toBe(201);
    const d = await api('PUT', '/checkins/2026-12/draft', {
      values: { [paxg]: '0.5', [xaut]: '0.5', [bar]: '31.1035' },
      rates: { IDR: '0.0000625', PAXG: '4000', XAUT: '3990', GOLDG: '128.6' },
    });
    expect(d.statusCode, d.body).toBe(200);
    expect((await api('POST', '/checkins/2026-12/save', { version: 1 })).statusCode).toBe(200);
    const goal = (await api('GET', '/goals')).json().items[0];
    expect(goal).toMatchObject({
      measure: 'gold_oz',
      currency: 'XAU',
      evaluation: { status: 'reached', unit: 'XAU' },
    });
    // 31.1035 g is a hair over one troy ounce (31.1034768 g).
    expect(goal.evaluation.current.startsWith('2.0000007')).toBe(true);
  });
});
