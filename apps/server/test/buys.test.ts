import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
let api: Api;
let goal: string;

beforeEach(async () => {
  t = await makeApp();
  ({ api } = await setupOwner(t.app));
  const bank = (await api('POST', '/platforms', { name: 'BCA', kind: 'bank' })).json().id;
  const cash = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Tahapan', unit: 'IDR' })
  ).json().id;
  goal = (
    await api('POST', '/goals', {
      name: 'Cash floor',
      kind: 'floor',
      measure: 'classes',
      classes: ['cash'],
      currency: 'IDR',
      amount: '40000000',
    })
  ).json().id;
  await api('PUT', '/checkins/2026-12/draft', { values: { [cash]: '44000000' }, rates: {} });
  await api('POST', '/checkins/2026-12/save', { version: 1 });
});
afterEach(async () => t.close());

describe('buy check', () => {
  it('says whether a buy stays above the floor, with the last lesson', async () => {
    const ok = (
      await api('POST', '/buys/check', { amount: '3000000', unit: 'IDR', paysFrom: 'class:cash' })
    ).json();
    expect(ok).toMatchObject({
      hasData: true,
      breaks: false,
      available: '44000000',
      affected: [{ goalId: goal, after: '41000000', surplus: '4000000' }],
      lesson: null,
    });
    await api('POST', '/notes', { month: '2026-12', text: 'x' });
    await t.db.db
      .insertInto('notes')
      .values({
        id: 'L1',
        household_id: (
          await t.db.db.selectFrom('households').select('id').executeTakeFirstOrThrow()
        ).id,
        goal_id: goal,
        month: '2026-11',
        kind: 'lesson',
        text: 'Wait 48 hours.',
        created_at: '2026-11-30T00:00:00Z',
        updated_at: '2026-11-30T00:00:00Z',
      })
      .execute();
    const bad = (
      await api('POST', '/buys/check', { amount: '10000000', unit: 'IDR', paysFrom: 'class:cash' })
    ).json();
    expect(bad).toMatchObject({
      breaks: true,
      affected: [{ shortBy: '6000000' }],
      lesson: { goalId: goal, month: '2026-11', text: 'Wait 48 hours.' },
    });
    expect(
      (await api('POST', '/buys/check', { amount: '0', unit: 'IDR', paysFrom: 'class:cash' }))
        .statusCode,
    ).toBe(400);
    expect(
      (
        await api('POST', '/buys/check', { amount: '1', unit: 'IDR', paysFrom: 'class:boats' })
      ).json().error.code,
    ).toBe('invalid_source');
    expect(
      (
        await api('POST', '/buys/check', { amount: '1', unit: 'IDR', paysFrom: 'holding:nope' })
      ).json().error.code,
    ).toBe('invalid_source');
    expect(
      (
        await api('POST', '/buys/check', { amount: '1', unit: 'USD', paysFrom: 'class:cash' })
      ).json().error.code,
    ).toBe('missing_rates');
  });

  it('logs buys and runs a 48-hour cooling off', async () => {
    await api('POST', '/buys', {
      what: 'ETH',
      amount: '3000000',
      unit: 'IDR',
      paysFrom: 'class:cash',
      cooling: false,
    });
    const id = (
      await api('POST', '/buys', {
        what: 'BTC',
        amount: '10000000',
        unit: 'IDR',
        paysFrom: 'class:cash',
        cooling: true,
      })
    ).json().id;
    let list = (await api('GET', '/buys')).json().items;
    expect(list.map((b: { what: string; status: string }) => [b.what, b.status])).toEqual([
      ['BTC', 'cooling'],
      ['ETH', 'logged'],
    ]);
    expect(list[0].coolingEnded).toBe(false);
    expect(
      (await api('PATCH', `/buys/${id}`, { version: 1, status: 'bought' })).json().error.code,
    ).toBe('still_cooling');
    t.clock.set(new Date(t.clock.now().getTime() + 49 * 60 * 60 * 1000));
    const { client, cookieOf, OWNER } = await import('./helpers.ts');
    api = client(
      t.app,
      cookieOf(
        await client(t.app)('POST', '/auth/login', {
          email: OWNER.email,
          password: OWNER.password,
        }),
      ),
    );
    list = (await api('GET', '/buys')).json().items;
    expect(list[0].coolingEnded).toBe(true);
    expect((await api('PATCH', `/buys/${id}`, { version: 1, status: 'bought' })).statusCode).toBe(
      200,
    );
    expect(
      (await api('PATCH', `/buys/${id}`, { version: 2, status: 'cancelled' })).json().error.code,
    ).toBe('not_cooling');
  });
});
