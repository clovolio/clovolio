import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { coinGeckoProvider, fiatProvider } from '../src/modules/prices/providers.ts';
import { type Api, type TestApp, makeApp, setupOwner } from './helpers.ts';

// The test clock is 2026-12-05T10:00Z, so CoinGecko's 365-day window starts about 2025-12-05.
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAY = 86_400_000;

const mapping = {
  layout: 'long',
  headerRow: 0,
  locale: 'en',
  columns: { month: 0, platform: 1, holding: 2, amount: 3, unit: 4 },
  defaults: {},
};

/** `n` months ending Oct 2026, one holding in `unit` per month. */
function sheet(n: number, unit: string, amount = '1') {
  const lines = ['Month,Platform,Holding,Amount,Unit'];
  for (let i = n - 1; i >= 0; i--) {
    const idx = 2026 * 12 + 9 - i;
    lines.push(`${MON[idx % 12]} ${Math.floor(idx / 12)},Bank,${unit},${amount},${unit}`);
  }
  return lines.join('\n') + '\n';
}

type Net = { urls: string[]; mode: 'ok' | 429 | 'throw' };

/** Frankfurter business days (Mon-Fri): IDR 16000 + day index, EUR 0.9 per USD; CoinGecko daily points. */
function fakeNet(net: Net): typeof fetch {
  return (async (input: string | URL) => {
    const url = String(input);
    net.urls.push(url);
    const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });
    if (url.includes('frankfurter')) {
      const m = /v1\/(\d{4}-\d{2}-\d{2})\.\.(\d{4}-\d{2}-\d{2})/.exec(url);
      if (!m) return new Response('single', { status: 500 });
      const rates: Record<string, Record<string, number>> = {};
      for (let t = Date.parse(m[1]!); t <= Date.parse(m[2]!); t += DAY) {
        const d = new Date(t);
        if (d.getUTCDay() % 6 === 0) continue;
        rates[d.toISOString().slice(0, 10)] = {
          IDR: 16000 + (Math.floor(t / DAY) % 1000),
          EUR: 0.9,
        };
      }
      return json({ rates });
    }
    if (url.includes('market_chart/range')) {
      if (net.mode === 429) return new Response('slow down', { status: 429 });
      if (net.mode === 'throw') throw new Error('offline');
      const q = new URL(url).searchParams;
      const prices: [number, number][] = [];
      for (
        let t = Math.ceil(Number(q.get('from')) / 86400) * 86400;
        t <= Number(q.get('to'));
        t += 86400
      )
        prices.push([t * 1000, 50000 + Math.floor(t / 86400)]);
      return json({ prices });
    }
    return new Response('not found', { status: 404 });
  }) as typeof fetch;
}

let t: TestApp;
let api: Api;
let net: Net;

beforeEach(async () => {
  net = { urls: [], mode: 'ok' };
  const f = fakeNet(net);
  t = await makeApp({ builtInPriceProviders: [coinGeckoProvider('k', f), fiatProvider(f)] });
  ({ api } = await setupOwner(t.app));
});
afterEach(async () => t.close());

async function preview(text: string) {
  const parsed = await api('POST', '/import/parse', { kind: 'text', text });
  const rows = parsed.json().sheets[0].rows;
  const r = await api('POST', '/import/preview', { rows, mapping });
  expect(r.statusCode, r.body).toBe(200);
  return r.json().months as { month: string; rates: { unit: string; value: string | null }[] }[];
}

describe('import rate history in ranges', () => {
  it('previews 180 fiat months with one Frankfurter call, and the same rates as before', async () => {
    const months = await preview(sheet(180, 'EUR'));
    expect(months).toHaveLength(180);
    expect(net.urls).toHaveLength(1);
    expect(net.urls[0]).toMatch(/frankfurter\.dev\/v1\/\d{4}-\d{2}-\d{2}\.\.\d{4}-\d{2}-\d{2}/);
    // 2026-10-31 is a Saturday: Friday the 30th is the latest rate on or before it.
    const day = Date.parse('2026-10-30') / DAY;
    const oct = months.find((m) => m.month === '2026-10')!;
    const idr = 16000 + (day % 1000);
    expect(oct.rates.map((r) => r.unit)).toEqual(['USD', 'EUR']);
    expect(Number(oct.rates[0]!.value)).toBeCloseTo(idr, 6);
    expect(Number(oct.rates[1]!.value)).toBeCloseTo(idr / 0.9, 3);
    // A later preview is served from the per-month cache.
    await preview(sheet(180, 'EUR'));
    expect(net.urls).toHaveLength(1);
  });

  it('asks CoinGecko only inside its 365-day window, one call per coin', async () => {
    const months = await preview(sheet(24, 'BTC'));
    const coin = net.urls.filter((u) => u.includes('coingecko'));
    expect(coin).toHaveLength(1);
    const from = Number(new URL(coin[0]!).searchParams.get('from')) * 1000;
    expect(from).toBeGreaterThanOrEqual(Date.parse('2026-12-05') - 365 * DAY);
    const btc = (m: string) =>
      months.find((x) => x.month === m)!.rates.find((r) => r.unit === 'BTC')!;
    expect(btc('2024-11').value).toBeNull();
    // Inside the window: the price on the last day of the month (00:00 UTC point).
    expect(btc('2026-10').value).not.toBeNull();
  });

  it('retries a coin whose call failed on the next preview, instead of after a day', async () => {
    net.mode = 429;
    const first = await preview(sheet(3, 'BTC'));
    expect(first.every((m) => m.rates.find((r) => r.unit === 'BTC')!.value === null)).toBe(true);
    net.mode = 'ok';
    const second = await preview(sheet(3, 'BTC'));
    expect(
      second.find((m) => m.month === '2026-10')!.rates.find((r) => r.unit === 'BTC')!.value,
    ).not.toBeNull();
    net.mode = 'throw';
    net.urls.length = 0;
    await preview(sheet(3, 'ETH'));
    net.mode = 'ok';
    const n = net.urls.length;
    await preview(sheet(3, 'ETH'));
    expect(net.urls.length).toBeGreaterThan(n);
  });
});
