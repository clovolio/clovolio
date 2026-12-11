import { afterEach, describe, expect, it } from 'vitest';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let calls: {
  url: string;
  body: { model: string; messages: { role: string; content: string }[] } & Record<string, unknown>;
  headers: Headers;
  auth: string;
}[];
/** What the fake Anthropic API answers (the OpenAI-compatible fake always answers the same). */
let anthropicReply: Record<string, unknown>;
afterEach(async () => t.close());

async function start(
  env: Record<string, string> = {
    AI_API_KEY: 'sk-test-key-123',
    AI_BASE_URL: 'https://ai.example.com/v1/',
    AI_MODEL: 'small',
  },
) {
  calls = [];
  anthropicReply = {
    id: 'msg_1',
    type: 'message',
    role: 'assistant',
    model: 'claude-sonnet-5-5',
    content: [
      { type: 'thinking', thinking: '', signature: 'sig' },
      { type: 'text', text: '**Both floors held.** Cash grew.' },
    ],
    stop_reason: 'end_turn',
    stop_details: null,
    usage: { input_tokens: 10, output_tokens: 10 },
  };
  const fetch = (async (url: string, init: RequestInit) => {
    if (new URL(String(url)).origin !== 'https://ai.example.com')
      throw new Error('network is disabled in tests');
    const headers = new Headers(init.headers);
    calls.push({
      url: String(url),
      body: JSON.parse(String(init.body)),
      headers,
      auth: String(headers.get('authorization')),
    });
    if (String(url).endsWith('/v1/messages') || String(url).includes('/v1/messages?'))
      return new Response(JSON.stringify(anthropicReply), {
        status: 200,
        headers: { 'content-type': 'application/json' },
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
    // Amounts and months are written the way the app shows them, so the summary matches it.
    expect(preview).toMatchObject({
      language: 'en',
      month: 'November 2026',
      liquidNetWorth: 'Rp 20M',
      byClass: [{ assetClass: 'cash', value: 'Rp 20M', pct: 100 }],
      goals: [{ kind: 'floor', status: 'safe', target: 'Rp 10M', current: 'Rp 20M' }],
    });
    const text = JSON.stringify(preview);
    expect(text).not.toMatch(/IDR/);
    expect(text).not.toContain('2026-11');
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
  it('speaks the Anthropic Messages API when AI_PROVIDER is anthropic', async () => {
    await start({
      AI_PROVIDER: 'anthropic',
      AI_API_KEY: 'sk-ant-test-key',
      AI_BASE_URL: 'https://ai.example.com',
    });
    await api('PUT', '/ai/settings', { enabled: true, includeNotes: false });
    const preview = (await api('GET', '/ai/preview?month=2026-11')).json().payload;
    const s = (await api('POST', '/checkins/2026-11/summary')).json();
    expect(s.text).toBe('Both floors held. Cash grew.');
    const c = calls[0]!;
    expect(c.url.startsWith('https://ai.example.com/v1/messages')).toBe(true);
    expect(c.auth).toBe('Bearer sk-ant-test-key');
    expect(c.headers.get('anthropic-beta')).toContain('server-side-fallback-2026-07-01');
    expect(c.body).toMatchObject({
      model: 'claude-sonnet-5-5',
      fallbacks: 'default',
      output_config: { effort: 'low' },
    });
    expect(c.body).not.toHaveProperty('temperature');
    expect(typeof c.body.system).toBe('string');
    expect(JSON.parse(c.body.messages[0]!.content)).toEqual(preview);
    expect(t.logs.join('')).not.toContain('sk-ant-test-key');

    // A declined request is a calm error, not an empty summary.
    anthropicReply = { ...anthropicReply, content: [], stop_reason: 'refusal' };
    const r = await api('POST', '/checkins/2026-11/summary');
    expect(r.statusCode).toBe(502);
    expect(r.json().error.code).toBe('ai_failed');
  });

  it('sends no fallbacks for a model without server-side fallback', async () => {
    await start({
      AI_PROVIDER: 'anthropic',
      AI_API_KEY: 'sk-ant-test-key',
      AI_BASE_URL: 'https://ai.example.com',
      AI_MODEL: 'claude-haiku-5-5',
    });
    await api('PUT', '/ai/settings', { enabled: true, includeNotes: false });
    expect((await api('POST', '/checkins/2026-11/summary')).statusCode).toBe(200);
    expect(calls[0]!.body.model).toBe('claude-haiku-5-5');
    expect(calls[0]!.body).not.toHaveProperty('fallbacks');
    expect(calls[0]!.headers.get('anthropic-beta')).toBeNull();
  });
});
