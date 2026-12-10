import { afterEach, describe, expect, it } from 'vitest';
import { coinGeckoProvider, fiatProvider } from '../src/modules/prices/providers.ts';
import { PriceService } from '../src/modules/prices/service.ts';
import { type TestApp, makeApp, setupOwner } from './helpers.ts';

type Call = { url: string; headers: Record<string, string> };

function fakeFetch(routes: Record<string, unknown>, calls: Call[] = []) {
  return (async (input: string | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, headers: (init?.headers ?? {}) as Record<string, string> });
    const key = Object.keys(routes).find((k) => url.includes(k));
    if (!key) return new Response('not found', { status: 404 });
    return new Response(JSON.stringify(routes[key]), {
      status: 200,
      headers: { 'content-type': 'application/json' },
    });
  }) as typeof fetch;
}

const SIMPLE = {
  bitcoin: { usd: 90000 },
  tether: { usd: 0.9991 },
  'pax-gold': { usd: 3110.34768 },
  'tether-gold': { usd: 3105 },
};
const FIAT = { result: 'success', rates: { IDR: 16500, SGD: 1.3, USD: 1 } };

describe('providers', () => {
  it('CoinGecko batches every coin in one call with the demo key header', async () => {
    const calls: Call[] = [];
    const p = coinGeckoProvider('demo-key', fakeFetch({ 'simple/price': SIMPLE }, calls));
    const q = await p.fetch(['BTC', 'USDT', 'IDR']);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toContain('ids=bitcoin,tether');
    expect(calls[0]!.headers['x-cg-demo-api-key']).toBe('demo-key');
    expect(q).toEqual([
      { unit: 'BTC', usdPerUnit: '90000', source: 'coingecko' },
      { unit: 'USDT', usdPerUnit: '0.9991', source: 'coingecko' },
    ]);
  });
  it('fiat rates are inverted from USD quotes; history uses Frankfurter for ECB currencies', async () => {
    const calls: Call[] = [];
    const p = fiatProvider(
      fakeFetch(
        { 'open.er-api.com': FIAT, 'frankfurter.dev': { rates: { '2026-10-30': { IDR: 16000 } } } },
        calls,
      ),
    );
    const q = await p.fetch(['IDR', 'SGD', 'BTC']);
    expect(q.find((x) => x.unit === 'IDR')!.usdPerUnit.startsWith('0.0000606060606')).toBe(true);
    const h = await p.history!(['IDR', 'SAR'], '2026-10-31');
    expect(calls.at(-1)!.url).toContain('/v1/2026-10-31..2026-10-31?from=USD&to=IDR');
    expect(h).toEqual([{ unit: 'IDR', usdPerUnit: '0.0000625', source: 'frankfurter' }]);
  });
  it('prices XAUT (Tether Gold) through CoinGecko', async () => {
    const calls: Call[] = [];
    const p = coinGeckoProvider('k', fakeFetch({ 'simple/price': SIMPLE }, calls));
    expect(await p.fetch(['XAUT'])).toEqual([
      { unit: 'XAUT', usdPerUnit: '3105', source: 'coingecko' },
    ]);
    expect(calls[0]!.url).toContain('ids=tether-gold');
  });
  it('fails clearly on bad responses', async () => {
    await expect(
      fiatProvider(fakeFetch({ 'open.er-api.com': { result: 'error' } })).fetch(['IDR']),
    ).rejects.toThrow(/no rates/);
    await expect(coinGeckoProvider('k', fakeFetch({})).fetch(['BTC'])).rejects.toThrow(/404/);
  });
});

describe('price cache and API', () => {
  let t: TestApp;
  afterEach(async () => t.close());

  async function withProviders() {
    const calls: Call[] = [];
    const f = fakeFetch(
      {
        'simple/price': SIMPLE,
        'open.er-api.com': FIAT,
        '/coins/bitcoin/market_chart/range': { prices: [[Date.parse('2026-10-31'), 70000]] },
        'frankfurter.dev': { rates: { '2026-10-30': { IDR: 16000 } } },
      },
      calls,
    );
    t = await makeApp({ builtInPriceProviders: [coinGeckoProvider('k', f), fiatProvider(f)] });
    const { api } = await setupOwner(t.app);
    const bn = (await api('POST', '/platforms', { name: 'Binance', kind: 'exchange' })).json().id;
    await api('POST', `/platforms/${bn}/holdings`, { name: 'BTC', unit: 'BTC' });
    await api('POST', `/platforms/${bn}/holdings`, { name: 'Gold', unit: 'GOLDG' });
    await api('POST', `/platforms/${bn}/holdings`, { name: 'Gold ounces', unit: 'XAU' });
    return { api, calls };
  }

  it('refreshes crypto at most every 30 minutes, counts calls, derives gold per gram', async () => {
    const { api, calls } = await withProviders();
    expect((await api('POST', '/prices/refresh')).json()).toEqual({
      crypto: 'refreshed',
      fiat: 'refreshed',
    });
    expect((await api('POST', '/prices/refresh')).json().crypto).toBe('too_soon');
    const p = (await api('GET', '/prices')).json();
    expect(p.crypto).toMatchObject({ enabled: true, callsThisMonth: 1, monthlyLimit: 10000 });
    const byUnit = Object.fromEntries(p.rates.map((r: { unit: string }) => [r.unit, r]));
    expect(byUnit.BTC).toMatchObject({
      usdPerUnit: '90000',
      source: 'coingecko',
      basePerUnit: '1485000000',
      manual: false,
    });
    expect(byUnit.GOLDG).toMatchObject({ usdPerUnit: '100', source: 'derived-paxg' });
    expect(byUnit.XAU).toMatchObject({ usdPerUnit: '3110.34768', source: 'derived-paxg' });
    expect(byUnit.IDR.basePerUnit).toBe('1');
    expect(calls.filter((c) => c.url.includes('simple/price'))).toHaveLength(1);
    t.clock.set(new Date(t.clock.now().getTime() + 11 * 60 * 1000));
    expect((await api('POST', '/prices/refresh')).json().crypto).toBe('too_soon');
    t.clock.set(new Date(t.clock.now().getTime() + 20 * 60 * 1000));
    expect((await api('POST', '/prices/refresh')).json().crypto).toBe('refreshed');
  });

  it('fetches fiat again at once when a new currency has no rate yet', async () => {
    const { api } = await withProviders();
    expect((await api('POST', '/prices/refresh')).json().fiat).toBe('refreshed');
    expect(await t.app.clovolio.prices.refreshFiat()).toBe('too_soon');
    await api('PUT', '/display-currencies', { codes: ['SGD'] });
    const sgd = (await api('GET', '/prices'))
      .json()
      .rates.find((r: { unit: string }) => r.unit === 'SGD');
    expect(sgd.source).toBe('exchangerate-api');
    await t.db.db.deleteFrom('price_cache').where('unit', '=', 'SGD').execute();
    expect(await t.app.clovolio.prices.refreshFiat()).toBe('refreshed');
  });

  it('only refreshes crypto from the job while the app is in use', async () => {
    await withProviders();
    t.clock.set(new Date(t.clock.now().getTime() + 60 * 60 * 1000));
    expect(await t.app.clovolio.prices.refreshCrypto()).toBe('inactive');
  });

  it('keeps manual overrides over provider prices and can clear them', async () => {
    const { api } = await withProviders();
    expect(
      (await api('PUT', '/prices/BTC/manual', { basePerUnit: '1500000000' })).json().error.code,
    ).toBe('base_rate_missing');
    expect((await api('PUT', '/prices/USD/manual', { basePerUnit: '16000' })).statusCode).toBe(200);
    expect((await api('PUT', '/prices/BTC/manual', { basePerUnit: '1600000000' })).statusCode).toBe(
      200,
    );
    await api('POST', '/prices/refresh');
    let rates = (await api('GET', '/prices')).json().rates;
    expect(rates.find((r: { unit: string }) => r.unit === 'BTC')).toMatchObject({
      manual: true,
      basePerUnit: '1600000000',
    });
    expect(rates.find((r: { unit: string }) => r.unit === 'IDR')).toMatchObject({ manual: true });
    await api('DELETE', '/prices/BTC/manual');
    rates = (await api('GET', '/prices')).json().rates;
    expect(rates.find((r: { unit: string }) => r.unit === 'BTC')).toBeUndefined();
    expect((await api('PUT', '/prices/IDR/manual', { basePerUnit: '1' })).statusCode).toBe(400);
  });

  it('serves rate history for past months and caches it', async () => {
    const { api, calls } = await withProviders();
    const h = (await api('GET', '/rates/history?month=2026-10')).json();
    expect(h.rates).toMatchObject({ IDR: '0.0000625', BTC: '70000' });
    expect(h.sources).toMatchObject({ IDR: 'frankfurter', BTC: 'coingecko' });
    const n = calls.length;
    await api('GET', '/rates/history?month=2026-10');
    expect(calls.length).toBe(n);
  });

  it('asks again for coins once a coin price source is set up', async () => {
    // No CoinGecko key yet: nothing can answer for BTC, so it must not be remembered as "no history".
    t = await makeApp({ builtInPriceProviders: [] });
    const { api } = await setupOwner(t.app);
    expect((await api('GET', '/rates/history?month=2026-10')).json().rates.BTC).toBeUndefined();
    await t.app.clovolio.prices.history('2026-10', ['BTC']);
    const later = new PriceService({
      db: t.app.clovolio.db,
      clock: t.clock,
      providers: [
        coinGeckoProvider(
          'k',
          fakeFetch({
            '/coins/bitcoin/market_chart/range': { prices: [[Date.parse('2026-10-31'), 70000]] },
          }),
        ),
      ],
      log: { warn() {} },
      tz: 'Asia/Jakarta',
    });
    expect((await later.history('2026-10', ['BTC'])).rates.BTC).toBe('70000');
  });

  it('derives past gold ounce and gram prices from PAXG history', async () => {
    const f = fakeFetch({
      '/coins/pax-gold/market_chart/range': { prices: [[Date.parse('2026-10-31'), 3110.34768]] },
    });
    t = await makeApp({ builtInPriceProviders: [coinGeckoProvider('k', f)] });
    const h = await t.app.clovolio.prices.history('2026-10', ['XAU', 'GOLDG']);
    expect(h.rates).toMatchObject({ XAU: '3110.34768', GOLDG: '100' });
    expect(h.sources).toMatchObject({ XAU: 'derived-paxg', GOLDG: 'derived-paxg' });
  });
  it('retries a month with no coin history after a day, not on every request', async () => {
    const calls: Call[] = [];
    t = await makeApp({ builtInPriceProviders: [coinGeckoProvider('k', fakeFetch({}, calls))] });
    const prices = t.app.clovolio.prices;
    expect((await prices.history('2026-10', ['BTC'])).rates.BTC).toBeUndefined();
    const n = calls.length;
    await prices.history('2026-10', ['BTC']);
    expect(calls.length).toBe(n);
    t.clock.set(new Date(t.clock.now().getTime() + 25 * 60 * 60 * 1000));
    await prices.history('2026-10', ['BTC']);
    expect(calls.length).toBe(n + 1);
  });

  it('reports failures and keeps the old cache', async () => {
    t = await makeApp({ builtInPriceProviders: [coinGeckoProvider('k', fakeFetch({}))] });
    const { api } = await setupOwner(t.app);
    const bn = (await api('POST', '/platforms', { name: 'B', kind: 'exchange' })).json().id;
    await api('POST', `/platforms/${bn}/holdings`, { name: 'BTC', unit: 'BTC' });
    expect((await api('POST', '/prices/refresh')).json()).toEqual({
      crypto: 'failed',
      fiat: 'disabled',
    });
    expect(t.logs.some((l) => l.includes('price refresh failed'))).toBe(true);
  });

  it('cleans up expired sessions', async () => {
    t = await makeApp();
    await setupOwner(t.app);
    t.clock.set(new Date(t.clock.now().getTime() + 13 * 60 * 60 * 1000));
    const { cleanup } = await import('../src/jobs/index.ts');
    await cleanup(t.app);
    expect(await t.db.db.selectFrom('sessions').selectAll().execute()).toHaveLength(0);
  });
});
