import { afterEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let calls: {
  url: string;
  body: { model: string; messages: { role: string; content: string }[] };
  auth: string;
}[];
afterEach(async () => t.close());

async function start(
  env: Record<string, string> = {
    AI_API_KEY: 'sk-test-key-123',
    AI_BASE_URL: 'https://ai.example.com/v1/',
    AI_MODEL: 'small',
  },
) {
  calls = [];
  const fetch = (async (url: string, init: RequestInit) => {
    if (!String(url).startsWith('https://ai.example.com'))
      throw new Error('network is disabled in tests');
    calls.push({
      url: String(url),
      body: JSON.parse(String(init.body)),
      auth: String((init.headers as Record<string, string>).authorization),
    });
    return new Response(
      JSON.stringify({
        choices: [{ message: { content: '**Both floors held.** Crypto grew.\n\nKeep going.' } }],
      }),
      { status: 200 },
    );
  }) as typeof globalThis.fetch;
  t = await makeApp({ fetch }, env);
  const s = await setupOwner(t.app);
  api = s.api;
  const bank = (await api('POST', '/platforms', { name: 'Secret Bank Name', kind: 'bank' })).json()
    .id;
  const cash = (
    await api('POST', `/platforms/${bank}/holdings`, { name: 'Holding Name XYZ', unit: 'IDR' })
  ).json().id;
  await api('POST', '/goals', {
    name: 'My private goal',
    kind: 'floor',
    measure: 'classes',
    classes: ['cash'],
    currency: 'IDR',
    amount: '10000000',
  });
  await api('PUT', '/checkins/2026-11/draft', {
    values: { [cash]: '20000000' },
    rates: {},
    note: 'Private month note',
  });
  await api('POST', '/checkins/2026-11/save', { version: 1 });
  return s.householdId;
}

describe('AI monthly summary', () => {
  it('is off without a key and off until the owner turns it on', async () => {
    await start({});
    expect((await api('GET', '/config')).json().features.ai).toBe(false);
    expect((await api('POST', '/checkins/2026-11/summary')).json().error.code).toBe('feature_off');
    await t.close();
    await start();
    expect((await api('GET', '/ai/settings')).json()).toEqual({
      enabled: false,
      includeNotes: false,
    });
    expect((await api('POST', '/checkins/2026-11/summary')).json().error.code).toBe('ai_off');
    expect(calls).toHaveLength(0);
  });

  it('preview is exactly what is sent: aggregates only, notes only with their switch', async () => {
    await start();
    const preview = (await api('GET', '/ai/preview?month=2026-11')).json().payload;
    expect(preview).toMatchObject({
      language: 'en',
      month: '2026-11',
      baseCurrency: 'IDR',
      liquidNetWorth: '20000000',
      byClass: [{ assetClass: 'cash', value: '20000000', pct: 100 }],
      goals: [{ kind: 'floor', status: 'safe', target: '10000000', current: '20000000' }],
    });
    const text = JSON.stringify(preview);
    for (const secret of [
      'Secret Bank Name',
      'Holding Name XYZ',
      'My private goal',
      'Private month note',
    ])
      expect(text).not.toContain(secret);

    await api('PUT', '/ai/settings', { enabled: true, includeNotes: false });
    const s = (await api('POST', '/checkins/2026-11/summary')).json();
    expect(s.text).toBe('Both floors held. Crypto grew. Keep going.');
    expect(calls[0]).toMatchObject({
      url: 'https://ai.example.com/v1/chat/completions',
      auth: 'Bearer sk-test-key-123',
      body: { model: 'small' },
    });
    expect(JSON.parse(calls[0]!.body.messages[1]!.content)).toEqual(preview);
    expect((await api('GET', '/checkins/2026-11/summary')).json().summary.text).toBe(s.text);

    await api('PUT', '/ai/settings', { enabled: true, includeNotes: true });
    expect(
      JSON.stringify((await api('GET', '/ai/preview?month=2026-11')).json().payload),
    ).toContain('Private month note');
    expect(t.logs.join('')).not.toContain('sk-test-key-123');
  });

  it('viewers cannot read or start summaries; provider errors are calm', async () => {
    const hh = await start();
    const viewer = await viewerClient(t, hh);
    for (const [m, u] of [
      ['GET', '/ai/preview?month=2026-11'],
      ['GET', '/checkins/2026-11/summary'],
      ['POST', '/checkins/2026-11/summary'],
    ] as const)
      expect((await viewer(m, u)).statusCode).toBe(403);
    expect((await api('GET', '/ai/preview?month=2026-01')).statusCode).toBe(404);
  });
});
