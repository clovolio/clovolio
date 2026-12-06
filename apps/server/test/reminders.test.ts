import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Mail } from '../src/lib/mail.ts';
import { renderEmail } from '../src/lib/mail.ts';
import type { PushSend } from '../src/notifiers/push.ts';
import { reminderService } from '../src/modules/reminders/service.ts';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let householdId: string;
let mail: Mail[];
let pushed: { endpoint: string; payload: string }[];
let pushFail: number | null;

beforeEach(async () => {
  mail = [];
  pushed = [];
  pushFail = null;
  const pushSend: PushSend = async (sub, payload) => {
    if (pushFail) throw Object.assign(new Error('gone'), { statusCode: pushFail });
    pushed.push({ endpoint: sub.endpoint, payload });
  };
  t = await makeApp({ mailer: { send: async (m) => void mail.push(m) }, pushSend });
  ({ api, householdId } = await setupOwner(t.app));
});
afterEach(async () => t.close());

async function seedBroken() {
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
  return { cash, goal };
}

describe('reminders', () => {
  it('monthly: owners only, once per month, and only while the month is due', async () => {
    await viewerClient(t, householdId);
    const r = reminderService(t.app);
    await r.monthly();
    await r.monthly();
    expect(mail).toHaveLength(1);
    expect(mail[0]).toMatchObject({
      to: 'sari@example.com',
      subject: 'Time for your December check-in',
    });
    expect(mail[0]!.text).toContain('Start check-in: http://localhost:3000/checkin');
  });

  it('weekly names a broken floor; cooling-off end is sent once; all can be turned off', async () => {
    const { cash, goal } = await seedBroken();
    await api('PUT', '/checkins/2026-12/draft', { values: { [cash]: '20000000' }, rates: {} });
    await api('POST', '/checkins/2026-12/save', {
      version: 1,
      plans: [{ goalId: goal, option: 'save', months: 3, note: 'Roof.' }],
    });
    await api('POST', '/buys', {
      what: 'BTC',
      amount: '1000000',
      unit: 'IDR',
      paysFrom: 'class:cash',
      cooling: true,
    });
    const r = reminderService(t.app);
    await r.weekly();
    expect(mail.at(-1)!.subject).toBe('Your goals this week');
    expect(mail.at(-1)!.text).toContain('Cash floor is below its floor.');
    expect(mail.at(-1)!.text).toContain('Waiting for your decision: BTC.');
    mail = [];
    await r.coolingEnded();
    expect(mail).toHaveLength(0);
    t.clock.set(new Date(t.clock.now().getTime() + 49 * 3600 * 1000));
    await r.coolingEnded();
    await r.coolingEnded();
    expect(mail.map((m) => m.subject)).toEqual(['Cooling off ended: BTC']);
  });

  it('settings turn reminders off', async () => {
    expect((await api('GET', '/reminders')).json()).toEqual({
      monthly: true,
      weekly: true,
      cooling: true,
    });
    await api('PUT', '/reminders', { monthly: false, weekly: true, cooling: true });
    await reminderService(t.app).monthly();
    expect(mail).toHaveLength(0);
  });

  it('viewers get a floor alert when the newest check-in breaks a floor (if shared)', async () => {
    const { cash, goal } = await seedBroken();
    await viewerClient(t, householdId);
    await api('PUT', '/checkins/2026-12/draft', { values: { [cash]: '20000000' }, rates: {} });
    await api('POST', '/checkins/2026-12/save', {
      version: 1,
      plans: [{ goalId: goal, option: 'save', months: 3, note: 'Roof.' }],
    });
    expect(mail.map((m) => [m.to, m.subject])).toEqual([
      ['viewer@example.com', 'A floor broke: Cash floor'],
    ]);
    // Never an amount in the alert.
    for (const a of ['20000000', '25000000', '20.000.000', '20,000,000'])
      expect(mail[0]!.text).not.toContain(a);
  });

  it('web push: subscribe, deliver, and drop a subscription the browser removed', async () => {
    const key = (await api('GET', '/push/key')).json().publicKey;
    expect(key).toMatch(/^[\w-]{80,}$/);
    expect((await api('GET', '/push/key')).json().publicKey).toBe(key);
    const sub = {
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'p', auth: 'a' },
    };
    expect(
      (await api('POST', '/push/subscriptions', { ...sub, endpoint: 'http://insecure' }))
        .statusCode,
    ).toBe(400);
    await api('POST', '/push/subscriptions', sub);
    await reminderService(t.app).monthly();
    expect(pushed).toHaveLength(1);
    expect(JSON.parse(pushed[0]!.payload)).toMatchObject({
      title: 'Time for your December check-in',
      url: 'http://localhost:3000/checkin',
    });
    pushFail = 410;
    await t.app.clovolio.notify({
      userId: (await t.db.db.selectFrom('users').select('id').executeTakeFirstOrThrow()).id,
      kind: 'x',
      subject: 's',
      text: 't',
    });
    expect(await t.db.db.selectFrom('push_subscriptions').selectAll().execute()).toEqual([]);
  });

  it('email templates escape what users typed', () => {
    const e = renderEmail({ lang: 'en', heading: '<b>x</b>', lines: ['a & b'], footer: 'f' });
    expect(e.html).toContain('&#60;b&#62;x&#60;/b&#62;');
    expect(e.html).toContain('a &#38; b');
    expect(e.text).toContain('<b>x</b>');
  });
});
