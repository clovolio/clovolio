import { afterEach, describe, expect, it } from 'vitest';
import type { Mail } from '../src/lib/mail.ts';
import {
  type Api,
  type TestApp,
  client,
  cookieOf,
  makeApp,
  setupOwner,
  viewerClient,
} from './helpers.ts';

let t: TestApp;
afterEach(async () => t.close());

const tokenOf = (link: string) => link.split('/invite/')[1]!;

describe('invites', () => {
  it('without SMTP the owner gets a single-use link that expires in 24 hours', async () => {
    t = await makeApp({ mailer: null });
    const { api } = await setupOwner(t.app);
    const res = await api('POST', '/users', { email: 'Budi@Example.com' });
    expect(res.statusCode).toBe(201);
    const { link, emailSent } = res.json();
    expect(emailSent).toBe(false);
    expect(link).toMatch(/^http:\/\/localhost:3000\/invite\/[\w-]{40,}$/);
    // Only the hash is stored.
    const row = await t.db.db.selectFrom('invites').selectAll().executeTakeFirstOrThrow();
    expect(row.token_hash).not.toContain(tokenOf(link));
    expect(row).toMatchObject({ email: 'budi@example.com', role: 'viewer' });

    const anon = client(t.app);
    expect((await anon('GET', `/invites/${tokenOf(link)}`)).json()).toEqual({
      email: 'budi@example.com',
      role: 'viewer',
      serverName: 'Home server',
    });
    expect(
      (
        await anon('POST', `/invites/${tokenOf(link)}/accept`, {
          name: 'Budi',
          password: 'short',
          language: 'id',
        })
      ).json().error.code,
    ).toBe('weak_password');
    const ok = await anon('POST', `/invites/${tokenOf(link)}/accept`, {
      name: 'Budi',
      password: 'budi password 1',
      language: 'id',
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user).toMatchObject({ name: 'Budi', role: 'viewer', language: 'id' });
    const budi = client(t.app, cookieOf(ok));
    expect((await budi('GET', '/goals')).statusCode).toBe(200);
    // Single use.
    expect(
      (
        await anon('POST', `/invites/${tokenOf(link)}/accept`, {
          name: 'X',
          password: 'another password',
          language: 'en',
        })
      ).json().error.code,
    ).toBe('invalid_invite');
    expect((await anon('GET', `/invites/${tokenOf(link)}`)).statusCode).toBe(404);

    // Expiry.
    const second = (await api('POST', '/users', { email: 'late@example.com' })).json();
    t.clock.set(new Date(t.clock.now().getTime() + 24 * 60 * 60 * 1000 + 1));
    expect((await anon('GET', `/invites/${tokenOf(second.link)}`)).json().error.code).toBe(
      'invalid_invite',
    );
  });

  it('with SMTP the invite is emailed and the link is not returned', async () => {
    const sent: Mail[] = [];
    t = await makeApp({ mailer: { send: async (m) => void sent.push(m) } });
    const { api } = await setupOwner(t.app);
    const res = (await api('POST', '/users', { email: 'budi@example.com' })).json();
    expect(res).toMatchObject({ emailSent: true, link: null });
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      to: 'budi@example.com',
      subject: 'Sari invited you to Clovolio',
    });
    expect(sent[0]!.html).toContain('/invite/');
    expect(sent[0]!.text).toContain('Accept the invite: http://localhost:3000/invite/');
    expect((await api('POST', '/users', { email: 'sari@example.com' })).json().error.code).toBe(
      'email_taken',
    );
    const list = (await api('GET', '/users')).json();
    expect(list.emailEnabled).toBe(true);
    expect(list.invites.map((i: { email: string }) => i.email)).toEqual(['budi@example.com']);
    expect((await api('DELETE', `/invites/${list.invites[0].id}`)).statusCode).toBe(200);
    expect((await api('GET', '/users')).json().invites).toEqual([]);
  });

  it('roles: keep one owner, role changes end sessions, owners cannot remove themselves', async () => {
    t = await makeApp({ mailer: null });
    const { api, householdId } = await setupOwner(t.app);
    const viewer = await viewerClient(t, householdId);
    const { members } = (await api('GET', '/users')).json();
    const [me, v] = members;
    expect((await api('PATCH', `/users/${me.id}`, { role: 'viewer' })).json().error.code).toBe(
      'last_owner',
    );
    expect((await api('DELETE', `/users/${me.id}`)).json().error.code).toBe('cannot_remove_self');
    expect((await viewer('POST', '/users', { email: 'x@example.com' })).statusCode).toBe(403);
    await api('PATCH', `/users/${v.id}`, { role: 'owner' });
    expect((await viewer('GET', '/goals')).statusCode).toBe(401);
    expect((await api('DELETE', `/users/${v.id}`)).statusCode).toBe(200);
    expect((await api('GET', '/users')).json().members).toHaveLength(1);
  });
});

describe('viewers', () => {
  const AMOUNTS = ['20000000', '10000000', '5000000', '25000000'];
  async function seed(api: Api) {
    const bank = (await api('POST', '/platforms', { name: 'BCA', kind: 'bank' })).json().id;
    const cash = (
      await api('POST', `/platforms/${bank}/holdings`, { name: 'Tahapan', unit: 'IDR' })
    ).json().id;
    const goal = (
      await api('POST', '/goals', {
        name: 'Cash floor',
        kind: 'floor',
        measure: 'classes',
        classes: ['cash'],
        currency: 'IDR',
        amount: '25000000',
      })
    ).json().id;
    await api('PUT', '/checkins/2026-10/draft', { values: { [cash]: '10000000' }, rates: {} });
    await api('POST', '/checkins/2026-10/save', {
      version: 1,
      plans: [{ goalId: goal, option: 'save', months: 3, note: 'Roof repair took 15 jt.' }],
    });
    await api('PUT', '/checkins/2026-11/draft', { values: { [cash]: '20000000' }, rates: {} });
    await api('POST', '/checkins/2026-11/save', {
      version: 1,
      plans: [{ goalId: goal, option: 'save', months: 2, note: 'Still short.' }],
    });
    await api('POST', '/life-events', {
      month: '2026-10',
      name: 'Roof',
      category: 'house',
      amount: '5000000',
      currency: 'IDR',
    });
    return { goal };
  }

  it('see goals, timeline and totals but no owner-only data', async () => {
    t = await makeApp();
    const { api, householdId } = await setupOwner(t.app);
    await seed(api);
    const viewer = await viewerClient(t, householdId);
    for (const url of ['/goals', '/summary', '/timeline', '/settings', '/prices'])
      expect((await viewer('GET', url)).statusCode, url).toBe(200);
    for (const url of [
      '/platforms',
      '/checkins',
      '/checkins/2026-11',
      '/buys',
      '/life-events',
      '/users',
      '/household/viewers',
    ])
      expect((await viewer('GET', url)).statusCode, url).toBe(403);
    for (const [m, url] of [
      ['POST', '/backup/export'],
      ['POST', '/buys/check'],
      ['POST', '/goals'],
      ['PUT', '/household/viewers'],
    ] as const)
      expect((await viewer(m, url, {})).statusCode, url).toBe(403);
    // Defaults: amounts shown, notes and lessons hidden.
    const goals = (await viewer('GET', '/goals')).json();
    expect(goals.masked).toBe(false);
    expect(goals.items[0].evaluation.current).toBe('20000000');
    expect(goals.items[0].lesson).toBeNull();
    expect((await viewer('GET', '/notes')).json().items).toEqual([]);
    expect((await api('GET', '/notes')).json().items.length).toBeGreaterThan(0);
  });

  it('with amounts hidden, no amount leaves the server', async () => {
    t = await makeApp();
    const { api, householdId } = await setupOwner(t.app);
    const { goal } = await seed(api);
    await api('PATCH', `/goals/${goal}`, {
      version: 1,
      amount: '24000000',
      reason: 'Lowered after the roof.',
    });
    expect(
      (
        await api('PUT', '/household/viewers', { amounts: false, notes: false, alerts: true })
      ).json(),
    ).toEqual({ amounts: false, notes: false, alerts: true });
    const viewer = await viewerClient(t, householdId);

    const goals = (await viewer('GET', '/goals')).json();
    expect(goals.masked).toBe(true);
    expect(goals.items[0]).toMatchObject({
      currency: '%',
      amount: '100',
      evaluation: {
        status: 'below_floor',
        unit: '%',
        current: '83.3',
        target: '100',
        shortBy: '16.7',
      },
      plan: { option: 'save', details: { unit: '%', months: 2 } },
      lesson: null,
    });
    const summary = (await viewer('GET', '/summary')).json();
    expect(summary).toMatchObject({
      masked: true,
      total: null,
      change: { abs: '100', pct: '100' },
      lifeEventsTotal: '0',
    });
    expect(summary.allocation[0]).toMatchObject({ assetClass: 'cash', value: '100', pct: 100 });
    const timeline = (await viewer('GET', '/timeline')).json();
    expect(timeline).toMatchObject({ masked: true, baseCurrency: '%', max: '100' });
    const history = (await viewer('GET', `/goals/${goal}/history`)).json();
    expect(history.items[0]).toMatchObject({
      field: 'amount',
      oldValue: null,
      newValue: null,
      reason: null,
    });

    const payloads = await Promise.all(
      [
        '/goals',
        '/summary',
        '/timeline',
        `/goals/${goal}/history`,
        '/notes',
        '/auth/me',
        '/settings',
      ].map(async (u) => (await viewer('GET', u)).body),
    );
    for (const body of payloads)
      for (const a of [...AMOUNTS, '24000000', '15 jt']) expect(body).not.toContain(a);
    // The owner still sees everything.
    expect((await api('GET', '/goals')).json().items[0].evaluation.current).toBe('20000000');
  });
});
