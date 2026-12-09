import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
let api: Api;
const ids = {} as { cash: string; rdpu: string; goal: string };
const rates = { IDR: '0.0000606060606060606060606060606' };

async function saveMonth(month: string, values: Record<string, string>, extra = {}) {
  const d = await api('PUT', `/checkins/${month}/draft`, { values, rates, note: 'first note' });
  expect(d.statusCode, d.body).toBe(200);
  const s = await api('POST', `/checkins/${month}/save`, { version: d.json().version, ...extra });
  expect(s.statusCode, s.body).toBe(200);
  return s.json().version as number;
}
const listed = async () =>
  (await api('GET', '/checkins')).json().items as {
    month: string;
    status: string;
    version: number;
    edited: boolean;
    editing: boolean;
  }[];

beforeEach(async () => {
  t = await makeApp();
  ({ api } = await setupOwner(t.app));
  const bank = (await api('POST', '/platforms', { name: 'Bank', kind: 'bank' })).json().id;
  ids.cash = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Savings', unit: 'IDR' })
  ).json().id;
  ids.rdpu = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Money market', unit: 'IDR' })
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
  await saveMonth('2026-11', { [ids.cash]: '45000000' });
});
afterEach(async () => t.close());

describe('editing a saved check-in', () => {
  it('the summary names the month being edited and does not call it due', async () => {
    const v = await saveMonth('2026-12', { [ids.cash]: '42000000' });
    expect((await api('GET', '/summary')).json()).toMatchObject({ due: false, editing: null });
    await api('POST', '/checkins/2026-12/reopen', { version: v });
    expect((await api('GET', '/summary')).json()).toMatchObject({ due: false, editing: '2026-12' });
    const d = (await api('GET', '/checkins/2026-12')).json();
    await api('POST', '/checkins/2026-12/save', { version: d.version });
    expect((await api('GET', '/summary')).json()).toMatchObject({ due: false, editing: null });
  });

  it('reopens a saved month as a draft with the same values, then saves the correction', async () => {
    const v = await saveMonth('2026-12', { [ids.cash]: '42000000' });
    const r = await api('POST', '/checkins/2026-12/reopen', { version: v });
    expect(r.statusCode, r.body).toBe(200);
    expect(r.json()).toEqual({ month: '2026-12', status: 'draft', version: v + 1 });
    expect((await api('GET', '/checkins/2026-12/form')).json().editing).toBe(true);
    const draft = (await api('GET', '/checkins/2026-12')).json();
    expect(draft).toMatchObject({ status: 'draft', values: { [ids.cash]: '42000000' } });
    expect((await listed()).find((x) => x.month === '2026-12')).toMatchObject({
      status: 'draft',
      editing: true,
      edited: false,
    });

    const d = await api('PUT', '/checkins/2026-12/draft', {
      version: v + 1,
      values: { [ids.cash]: '43000000' },
      rates,
    });
    const s = await api('POST', '/checkins/2026-12/save', { version: d.json().version });
    expect(s.statusCode, s.body).toBe(200);
    const saved = (await api('GET', '/checkins/2026-12')).json();
    expect(saved).toMatchObject({ status: 'saved', values: { [ids.cash]: '43000000' } });
    expect((await listed()).find((x) => x.month === '2026-12')).toMatchObject({
      status: 'saved',
      editing: false,
      edited: true,
    });
  });

  it('only reopens a saved month at its current version', async () => {
    const v = await saveMonth('2026-12', { [ids.cash]: '42000000' });
    expect((await api('POST', '/checkins/2026-12/reopen', { version: v - 1 })).statusCode).toBe(
      409,
    );
    await api('POST', '/checkins/2026-12/reopen', { version: v });
    const again = await api('POST', '/checkins/2026-12/reopen', { version: v + 1 });
    expect(again.json().error.code).toBe('not_saved');
    expect((await api('POST', '/checkins/2030-01/reopen', { version: 1 })).statusCode).toBe(404);
  });

  it('cancelling an edit puts back the saved values, rates, note and money sources', async () => {
    const d = await api('PUT', '/checkins/2026-12/draft', {
      values: { [ids.cash]: '32000000', [ids.rdpu]: '10000000' },
      rates,
      note: 'moved to a fund',
    });
    const v = (
      await api('POST', '/checkins/2026-12/save', {
        version: d.json().version,
        moves: { [ids.rdpu]: ids.cash },
      })
    ).json().version;
    await api('POST', '/checkins/2026-12/reopen', { version: v });
    await api('PUT', '/checkins/2026-12/draft', {
      version: v + 1,
      values: { [ids.cash]: '1' },
      rates: { IDR: '0.0001' },
    });
    const c = await api('POST', '/checkins/2026-12/cancel-edit', { version: v + 2 });
    expect(c.statusCode, c.body).toBe(200);
    expect(c.json()).toMatchObject({ month: '2026-12', status: 'saved' });
    const back = (await api('GET', '/checkins/2026-12')).json();
    expect(back).toMatchObject({
      status: 'saved',
      note: 'moved to a fund',
      values: { [ids.cash]: '32000000', [ids.rdpu]: '10000000' },
      rates: { IDR: rates.IDR },
    });
    const moves = await t.db.db.selectFrom('checkin_moves').selectAll().execute();
    expect(moves).toMatchObject([{ holding_id: ids.rdpu, source: ids.cash }]);
    expect((await listed()).find((x) => x.month === '2026-12')).toMatchObject({
      editing: false,
      edited: false,
    });
    expect(
      (await api('POST', '/checkins/2026-12/cancel-edit', { version: back.version })).json().error
        .code,
    ).toBe('not_editing');
  });

  it('keeps the realign plan made when the month was first saved', async () => {
    const v = await saveMonth(
      '2026-12',
      { [ids.cash]: '30000000' },
      { plans: [{ goalId: ids.goal, option: 'save', months: 5, note: 'Spent on a trip.' }] },
    );
    await api('POST', '/checkins/2026-12/reopen', { version: v });
    const d = await api('PUT', '/checkins/2026-12/draft', {
      version: v + 1,
      values: { [ids.cash]: '31000000' },
      rates,
    });
    // Still below the floor, but the floor already has a plan for this month.
    const review = (
      await api('POST', '/checkins/2026-12/review', { version: d.json().version })
    ).json();
    expect(review.goals[0]).toMatchObject({ planned: true, evaluation: { broken: true } });
    const s = await api('POST', '/checkins/2026-12/save', { version: d.json().version });
    expect(s.statusCode, s.body).toBe(200);
    const plans = await t.db.db.selectFrom('goal_plans').selectAll().execute();
    expect(plans).toHaveLength(1);
    const lessons = (await api('GET', '/notes')).json().items;
    expect(lessons).toHaveLength(1);
  });
});
