/**
 * Built-in price providers. Each makes at most one batched request.
 * `fetch` is injected so tests never touch the network.
 */
import { UNITS, toDecimalString, dec } from '@clovolio/core';
import type { PriceProvider, PriceQuote } from '../../extensions.ts';

export type Fetch = typeof fetch;

/** CoinGecko ids for the coin and stablecoin units in the catalog. */
export const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  PAXG: 'pax-gold',
  XAUT: 'tether-gold',
  USDT: 'tether',
  USDC: 'usd-coin',
};

const TIMEOUT_MS = 10_000;

async function getJson(
  f: Fetch,
  url: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const res = await f(url, {
    headers: { accept: 'application/json', ...headers },
    signal: AbortSignal.timeout(TIMEOUT_MS),
  });
  if (!res.ok) throw new Error(`${new URL(url).host} responded ${res.status}`);
  return res.json();
}

/** A JSON number from an API → canonical decimal string (prices only, never stored amounts). */
function decimalFromApi(n: unknown): string | null {
  if (typeof n !== 'number' && typeof n !== 'string') return null;
  const s = String(n);
  if (!/^\d+(\.\d+)?(e[-+]?\d+)?$/i.test(s)) return null;
  const d = dec(s);
  return d.isZero() ? null : toDecimalString(d);
}

/** CoinGecko Demo API (free key): one batched simple/price call for every coin in use. */
export function coinGeckoProvider(apiKey: string, f: Fetch = fetch): PriceProvider {
  const headers = { 'x-cg-demo-api-key': apiKey };
  return {
    id: 'coingecko',
    kind: 'crypto',
    supports: (u) => u in COINGECKO_IDS,
    async fetch(units) {
      const ids = units.filter((u) => u in COINGECKO_IDS).map((u) => COINGECKO_IDS[u]!);
      if (!ids.length) return [];
      const data = (await getJson(
        f,
        `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(',')}&vs_currencies=usd&precision=full`,
        headers,
      )) as Record<string, { usd?: number }>;
      const out: PriceQuote[] = [];
      for (const u of units) {
        const v = decimalFromApi(data[COINGECKO_IDS[u] ?? '']?.usd);
        if (v) out.push({ unit: u, usdPerUnit: v, source: 'coingecko' });
      }
      return out;
    },
    // Demo keys cover about the last 365 days; older months fall back to typed rates.
    async history(units, date) {
      const [y, m, d] = date.split('-');
      const out: PriceQuote[] = [];
      for (const u of units.filter((x) => x in COINGECKO_IDS)) {
        try {
          const data = (await getJson(
            f,
            `https://api.coingecko.com/api/v3/coins/${COINGECKO_IDS[u]}/history?date=${d}-${m}-${y}&localization=false`,
            headers,
          )) as {
            market_data?: { current_price?: { usd?: number } };
          };
          const v = decimalFromApi(data.market_data?.current_price?.usd);
          if (v) out.push({ unit: u, usdPerUnit: v, source: 'coingecko' });
        } catch {
          // Missing history for one coin is fine; the user types that rate.
        }
      }
      return out;
    },
  };
}

/** Currencies in the ECB reference rates that Frankfurter serves. */
const ECB = new Set(['AUD', 'CNY', 'EUR', 'GBP', 'IDR', 'JPY', 'MYR', 'SGD', 'USD']);

const FIAT = new Set(
  Object.values(UNITS)
    .filter((u) => u.kind === 'fiat')
    .map((u) => u.code),
);

/** usd_per_unit from "1 USD = n UNIT" quotes. */
function fromUsdBased(
  rates: Record<string, unknown>,
  units: readonly string[],
  source: string,
): PriceQuote[] {
  const out: PriceQuote[] = [];
  for (const u of units) {
    if (u === 'USD' || !FIAT.has(u)) continue;
    const v = decimalFromApi(rates[u]);
    if (v) out.push({ unit: u, usdPerUnit: toDecimalString(dec('1').dividedBy(dec(v))), source });
  }
  return out;
}

/**
 * Fiat: ExchangeRate-API open endpoint (no key, daily) for current rates; Frankfurter (ECB
 * reference rates, no key) for past months. ECB does not cover every currency (e.g. SAR).
 */
export function fiatProvider(f: Fetch = fetch): PriceProvider {
  return {
    id: 'exchangerate-api',
    kind: 'fiat',
    supports: (u) => FIAT.has(u) && u !== 'USD',
    async fetch(units) {
      const data = (await getJson(f, 'https://open.er-api.com/v6/latest/USD')) as {
        result?: string;
        rates?: Record<string, number>;
      };
      if (data.result !== 'success' || !data.rates)
        throw new Error('exchangerate-api returned no rates');
      return fromUsdBased(data.rates, units, 'exchangerate-api');
    },
    async history(units, date) {
      const want = units.filter((u) => ECB.has(u) && u !== 'USD');
      if (!want.length) return [];
      const data = (await getJson(
        f,
        `https://api.frankfurter.app/${date}?from=USD&to=${want.join(',')}`,
      )) as { rates?: Record<string, number> };
      return fromUsdBased(data.rates ?? {}, want, 'frankfurter');
    },
  };
}
