import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  type Api,
  OWNER,
  type TestApp,
  client,
  cookieOf,
  makeApp,
  setupOwner,
  viewerClient,
} from './helpers.ts';

let t: TestApp;
let api: Api;
let householdId: string;
const ids = {} as { cash: string; rdpu: string; btc: string; goal: string };
// 1 USD = 16,500 IDR; 1 BTC = 90,000 USD
const rates = { IDR: '0.0000606060606060606060606060606', BTC: '90000' };

beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
  const bank = (await api('POST', '/platforms', { name: 'Bank', kind: 'bank' })).json().id;
  const ex = (await api('POST', '/platforms', { name: 'Exchange', kind: 'exchange' })).json().id;
  ids.cash = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Savings', unit: 'IDR' })
  ).json().id;
  ids.rdpu = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Money market', unit: 'IDR' })
  ).json().id;
  ids.btc = (
    await api('POST', `/platforms/${ex}/holdings`, { name: 'BTC', unit: 'BTC' })
  ).json().id;
  ids.goal = (
    await api('POST', '/goals', {
      name: 'Cash floor',
      kind: 'floor',
      measure: 'classes',
      classes: ['cash'],
      currency: 'IDR',
      amount: '40000000',
    })
  ).json().id;
  // November (backfilled): cash 45 jt, BTC 0.01 → floor kept.
  await api('PUT', '/checkins/2026-11/draft', {
    values: { [ids.cash]: '45000000', [ids.btc]: '0.01' },
    rates,
    rateSources: { IDR: 'history', BTC: 'history' },
  });
  expect((await api('POST', '/checkins/2026-11/save', { version: 1 })).statusCode).toBe(200);
});
afterEach(async () => t.close());

async function december(values: Record<string, string>) {
  const d = await api('PUT', '/checkins/2026-12/draft', { values, rates });
  expect(d.statusCode, d.body).toBe(200);
  return d.json().version as number;
}

describe('review', () => {
  it('shows totals, change, goal states, realign options and new holdings', async () => {
    // Moved 10 jt from savings into a new money market fund; bought more BTC with savings.
    const v = await december({ [ids.cash]: '26000000', [ids.rdpu]: '10000000', [ids.btc]: '0.02' });
    const r = (await api('POST', '/checkins/2026-12/review', { version: v })).json();
    expect(r).toMatchObject({
      month: '2026-12',
      origin: 'live',
      baseCurrency: 'IDR',
      previousMonth: '2026-11',
      total: '65700000',
    });
    expect(r.change).toEqual({ abs: '5850000', pct: '9.8' });
    const g = r.goals[0];
    expect(g.evaluation).toMatchObject({
      status: 'below_floor',
      current: '36000000',
      shortBy: '4000000',
    });
    // The same goal at the previous saved month, to show what changed.
    expect(g.previous).toEqual({
      month: '2026-11',
      current: '45000000',
      change: { abs: '-9000000', pct: '-20' },
    });
    expect(g.realign).toMatchObject({
      gap: '4000000',
      move: { holdingId: ids.btc },
      save: { months: 3, perMonth: '1400000', backBy: '2027-03' },
      lower: { newAmount: '36000000' },
    });
    expect(r.newHoldings.map((h: { id: string }) => h.id)).toEqual([ids.rdpu]);
    expect(r.moveSources.map((h: { id: string }) => h.id).sort()).toEqual(
      [ids.cash, ids.btc].sort(),
    );
  });

  it('saves with moves and a lowered floor, writing plan, lesson and goal history', async () => {
    const v = await december({ [ids.cash]: '26000000', [ids.rdpu]: '10000000', [ids.btc]: '0.01' });
    expect(
      (
        await api('POST', '/checkins/2026-12/save', {
          version: v,
          moves: { [ids.btc]: 'new_money' },
        })
      ).json().error.code,
    ).toBe('invalid_move');
    expect(
      (
        await api('POST', '/checkins/2026-12/save', { version: v, moves: { [ids.rdpu]: ids.rdpu } })
      ).json().error.code,
    ).toBe('invalid_move');
    const noNote = await api('POST', '/checkins/2026-12/save', {
      version: v,
      plans: [{ goalId: ids.goal, option: 'lower', note: ' ' }],
    });
    expect(noNote.json().error.code).toBe('note_required');
    const ok = await api('POST', '/checkins/2026-12/save', {
      version: v,
      moves: { [ids.rdpu]: ids.cash },
      plans: [{ goalId: ids.goal, option: 'lower', note: 'The floor was too high for this year.' }],
    });
    expect(ok.json()).toEqual({ month: '2026-12', status: 'saved', version: v + 1 });
    const goals = (await api('GET', '/goals')).json();
    expect(goals.items[0]).toMatchObject({
      amount: '36000000',
      version: 2,
      plan: { option: 'lower', details: { newAmount: '36000000' } },
    });
    expect(goals.items[0].evaluation.status).toBe('safe');
    const history = await t.db.db.selectFrom('goal_history').selectAll().execute();
    expect(history).toMatchObject([
      { field: 'amount', old_value: '40000000', new_value: '36000000', month: '2026-12' },
    ]);
    const moves = await t.db.db.selectFrom('checkin_moves').selectAll().execute();
    expect(moves).toMatchObject([{ holding_id: ids.rdpu, source: ids.cash, amount: '10000000' }]);
    const notes = (await api('GET', '/notes')).json();
    expect(notes.items).toMatchObject([
      { kind: 'lesson', goalId: ids.goal, goalName: 'Cash floor', month: '2026-12' },
    ]);
  });

  it('uses the chosen number of months and resolves plans once the goal is safe', async () => {
    const v = await december({ [ids.cash]: '30000000' });
    await api('POST', '/checkins/2026-12/save', {
      version: v,
      plans: [{ goalId: ids.goal, option: 'save', months: 5, note: 'Spent on a trip.' }],
    });
    let g = (await api('GET', '/goals')).json().items[0];
    expect(g.plan.details).toMatchObject({ months: 5, perMonth: '2000000', backBy: '2027-05' });
    // Backfilling an older month does not resolve the current plan.
    await api('PUT', '/checkins/2026-10/draft', { values: { [ids.cash]: '50000000' }, rates: {} });
    await api('POST', '/checkins/2026-10/save', { version: 1 });
    g = (await api('GET', '/goals')).json().items[0];
    expect(g.plan).not.toBeNull();
    // January is safe again → plan resolved.
    t.clock.set(new Date('2027-01-05T10:00:00Z'));
    const login = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    api = client(t.app, cookieOf(login));
    await api('PUT', '/checkins/2027-01/draft', { values: { [ids.cash]: '41000000' }, rates: {} });
    await api('POST', '/checkins/2027-01/save', { version: 1 });
    g = (await api('GET', '/goals')).json().items[0];
    expect(g.plan).toBeNull();
    expect(g.lesson.text).toBe('Spent on a trip.');
  });

  it('rejects plans for goals that are not broken, and stale versions', async () => {
    const v = await december({ [ids.cash]: '50000000' });
    expect((await api('POST', '/checkins/2026-12/review', { version: v + 3 })).statusCode).toBe(
      409,
    );
    const r = await api('POST', '/checkins/2026-12/save', {
      version: v,
      plans: [{ goalId: ids.goal, option: 'save', note: 'nothing broke' }],
    });
    expect(r.json().error.code).toBe('plan_not_needed');
  });
});

describe('past months', () => {
  it('offers months without a saved check-in, the previous month and history rates', async () => {
    const f = (await api('GET', '/checkins/2026-10/form')).json();
    expect(f).toMatchObject({
      month: '2026-10',
      origin: 'backfilled',
      previous: null,
      cachedRates: {},
    });
    expect(f.availableMonths[0]).toBe('2026-12');
    expect(f.availableMonths).not.toContain('2026-11');
    expect(f.availableMonths).toHaveLength(36);
    const dec = (await api('GET', '/checkins/2026-12/form')).json();
    expect(dec.previous.month).toBe('2026-11');
    expect((await api('GET', '/checkins/2026-11')).json().rateSources).toEqual({
      IDR: 'history',
      BTC: 'history',
    });
  });
});

describe('notes, settings, server info', () => {
  it('adds notes and lists them newest first with a cursor', async () => {
    for (const [m, text] of [
      ['2026-10', 'a'],
      ['2026-11', 'b'],
      ['2026-12', 'c'],
    ]) {
      expect((await api('POST', '/notes', { month: m, text })).statusCode).toBe(201);
    }
    expect((await api('POST', '/notes', { month: '2027-02', text: 'x' })).statusCode).toBe(400);
    expect(
      (await api('POST', '/notes', { month: '2026-12', text: 'x', goalId: 'nope' })).statusCode,
    ).toBe(404);
    const p1 = (await api('GET', '/notes?limit=2')).json();
    expect(p1.items.map((n: { text: string }) => n.text)).toEqual(['c', 'b']);
    const p2 = (
      await api('GET', `/notes?limit=2&cursor=${encodeURIComponent(p1.nextCursor)}`)
    ).json();
    expect(p2.items.map((n: { text: string }) => n.text)).toEqual(['a']);
    expect(p2.nextCursor).toBeNull();
  });

  it('changes base and display currencies without touching history', async () => {
    const s = (await api('GET', '/settings')).json();
    expect(s).toMatchObject({
      baseCurrency: 'IDR',
      displayCurrencies: [],
      serverName: 'Home server',
    });
    expect((await api('PUT', '/display-currencies', { codes: ['IDR'] })).json().error.code).toBe(
      'base_not_display',
    );
    expect((await api('PUT', '/display-currencies', { codes: ['USD', 'BTC'] })).json()).toEqual({
      codes: ['USD', 'BTC'],
    });
    let sum = (await api('GET', '/summary')).json();
    expect(sum.inCurrencies).toEqual([
      { code: 'IDR', total: '59850000', changeAbs: null },
      { code: 'USD', total: '3627.272727272727272727', changeAbs: null },
      { code: 'BTC', total: '0.040303030303030303', changeAbs: null },
    ]);
    const changed = await api('PATCH', '/settings', { version: s.version, baseCurrency: 'USD' });
    expect(changed.json()).toMatchObject({ baseCurrency: 'USD', displayCurrencies: ['BTC'] });
    expect(
      (await api('PATCH', '/settings', { version: s.version, serverName: 'x' })).statusCode,
    ).toBe(409);
    sum = (await api('GET', '/summary')).json();
    expect(sum.total).toBe('3627.272727272727272727');
    const nov = (await api('GET', '/checkins/2026-11')).json();
    expect(nov.values[ids.cash]).toBe('45000000');
  });

  it('shows server info to owners only, and viewers cannot change settings', async () => {
    const info = (await api('GET', '/server-info')).json();
    expect(info).toMatchObject({
      version: expect.stringMatching(/^\d+\.\d+\.\d+$/),
      database: expect.stringMatching(/sqlite|postgres/),
      users: 1,
      smtp: false,
      coingeckoKey: false,
      aiKey: false,
      timeZone: 'Asia/Jakarta',
    });
    const viewer = await viewerClient(t, householdId);
    expect((await viewer('GET', '/server-info')).statusCode).toBe(403);
    expect((await viewer('PUT', '/display-currencies', { codes: ['USD'] })).statusCode).toBe(403);
    expect((await viewer('GET', '/settings')).statusCode).toBe(200);
  });
});
