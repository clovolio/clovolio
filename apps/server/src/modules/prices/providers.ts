/**
 * Built-in price providers. Each makes at most one batched request.
 * `fetch` is injected so tests never touch the network.
 */
import { UNITS, toDecimalString, dec } from '@clovolio/core';
import type { HistoryRange, PriceProvider, PriceQuote } from '../../extensions.ts';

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
  if (!res.ok)
    throw Object.assign(new Error(`${new URL(url).host} responded ${res.status}`), {
      status: res.status,
    });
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
    // Demo keys cover the last 365 days; older months are not asked (the user types those rates).
    historyWindowDays: 364,
    async history(units, date) {
      const r = await this.historyRange!(Object.fromEntries(units.map((u) => [u, [date]])));
      return r.quotes[date] ?? [];
    },
    // One market_chart/range call per coin, daily points (00:00 UTC) like the single-day endpoint.
    async historyRange(want) {
      const out: HistoryRange = { quotes: {}, failed: [] };
      await Promise.all(
        Object.entries(want)
          .filter(([u, dates]) => u in COINGECKO_IDS && dates.length)
          .map(async ([u, dates]) => {
            const sorted = [...dates].sort();
            const from = Date.parse(sorted[0]!) / 1000;
            const to = Date.parse(sorted[sorted.length - 1]!) / 1000 + 86_399;
            try {
              const data = (await getJson(
                f,
                `https://api.coingecko.com/api/v3/coins/${COINGECKO_IDS[u]}/market_chart/range?vs_currency=usd&from=${from}&to=${to}&interval=daily&precision=full`,
                headers,
              )) as { prices?: [number, number][] };
              const byDay = new Map<string, unknown>();
              for (const [ms, price] of data.prices ?? [])
                byDay.set(new Date(ms).toISOString().slice(0, 10), price);
              for (const date of dates) {
                const v = decimalFromApi(byDay.get(date));
                if (v)
                  (out.quotes[date] ??= []).push({ unit: u, usdPerUnit: v, source: 'coingecko' });
              }
            } catch (e) {
              // No data for this coin (404) is an answer; anything else is a failure to retry.
              if ((e as { status?: number }).status !== 404) out.failed.push(u);
            }
          }),
      );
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
      const r = await this.historyRange!(Object.fromEntries(units.map((u) => [u, [date]])));
      if (r.failed.length) throw new Error('frankfurter history failed');
      return r.quotes[date] ?? [];
    },
    // One time-series call for the whole range; each date takes the latest rate on or before it
    // (the ECB publishes on business days only).
    async historyRange(want) {
      const units = Object.keys(want).filter((u) => ECB.has(u) && u !== 'USD');
      const dates = [...new Set(units.flatMap((u) => want[u]!))].sort();
      if (!dates.length) return { quotes: {}, failed: [] };
      try {
        const data = (await getJson(
          f,
          `https://api.frankfurter.dev/v1/${dates[0]}..${dates[dates.length - 1]}?from=USD&to=${units.join(',')}`,
        )) as { rates?: Record<string, Record<string, unknown>> };
        const days = Object.keys(data.rates ?? {}).sort();
        const quotes: Record<string, PriceQuote[]> = {};
        for (const date of dates) {
          let day: string | undefined;
          for (const d of days) if (d <= date) day = d;
          if (!day) continue;
          const q = fromUsdBased(
            data.rates![day]!,
            units.filter((u) => want[u]!.includes(date)),
            'frankfurter',
          );
          if (q.length) quotes[date] = q;
        }
        return { quotes, failed: [] };
      } catch {
        return { quotes: {}, failed: units };
      }
    },
  };
}
