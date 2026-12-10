/**
 * Price cache: one shared server cache of usd_per_unit. Crypto refreshes
 * at most every 30 minutes and only while someone used the app in the last 30 minutes; fiat once
 * a day. Gold per gram is derived from PAXG. Manual overrides are never overwritten.
 */
import type { Kysely } from 'kysely';
import { currentMonth, goldGramFromPaxg, isUnitCode } from '@clovolio/core';
import type { Database } from '@clovolio/db';
import type { Clock } from '../../lib/time.ts';
import type { HistoryRange, PriceProvider, PriceQuote } from '../../extensions.ts';

export const CRYPTO_MIN_INTERVAL_MS = 30 * 60 * 1000;
export const ACTIVE_WINDOW_MS = 30 * 60 * 1000;
export const FIAT_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const COINGECKO_MONTHLY_LIMIT = 10_000;

type Db = Kysely<Database>;

async function kvGet(db: Db, key: string): Promise<string | null> {
  return (
    (await db.selectFrom('kv').select('value').where('key', '=', key).executeTakeFirst())?.value ??
    null
  );
}
async function kvSet(db: Db, key: string, value: string, now: string) {
  const r = await db
    .updateTable('kv')
    .set({ value, updated_at: now })
    .where('key', '=', key)
    .executeTakeFirst();
  if (Number(r.numUpdatedRows) === 0)
    await db.insertInto('kv').values({ key, value, updated_at: now }).execute();
}

/** Units whose source failed during one batch of history lookups (`provider|unit`). */
export interface HistoryRun {
  failed: Set<string>;
}

interface MonthHistory {
  key: string;
  known: {
    rates: Record<string, string>;
    sources: Record<string, string>;
    /** When a source that supports the unit answered with nothing (ISO time); older lists ignored. */
    tried?: Record<string, string> | string[];
  };
  tried: Record<string, string>;
  want: string[];
  date: string;
  answered: Set<string>;
}

export type RefreshResult =
  'refreshed' | 'too_soon' | 'inactive' | 'disabled' | 'failed' | 'nothing';

export class PriceService {
  private lastActivity = 0;
  private readonly db: Db;
  private readonly clock: Clock;
  private readonly providers: PriceProvider[];
  private readonly log: { warn(o: object, msg: string): void };
  private readonly tz: string;

  constructor(opts: {
    db: Db;
    clock: Clock;
    providers: PriceProvider[];
    log: { warn(o: object, msg: string): void };
    tz: string;
  }) {
    this.db = opts.db;
    this.clock = opts.clock;
    this.providers = opts.providers;
    this.log = opts.log;
    this.tz = opts.tz;
  }

  get cryptoEnabled() {
    return this.providers.some((p) => p.kind === 'crypto');
  }

  markActivity() {
    this.lastActivity = this.clock.now().getTime();
  }

  /** Units any household uses: open holdings, base and display currencies (USD is the pivot). */
  async unitsInUse(): Promise<string[]> {
    const [h, b, d] = await Promise.all([
      this.db
        .selectFrom('holdings')
        .select('unit')
        .where('status', '=', 'open')
        .distinct()
        .execute(),
      this.db.selectFrom('households').select('base_currency as unit').distinct().execute(),
      this.db.selectFrom('display_currencies').select('code as unit').distinct().execute(),
    ]);
    const units = new Set([...h, ...b, ...d].map((r) => r.unit));
    if (units.has('GOLDG') || units.has('XAU')) units.add('PAXG');
    units.delete('USD');
    return [...units].sort();
  }

  async cache(): Promise<
    { unit: string; usd_per_unit: string; source: string; fetched_at: string }[]
  > {
    return this.db.selectFrom('price_cache').selectAll().orderBy('unit').execute();
  }

  async cachedRates(): Promise<Record<string, string>> {
    return Object.fromEntries((await this.cache()).map((r) => [r.unit, r.usd_per_unit]));
  }

  private async store(quotes: PriceQuote[]) {
    const now = this.clock.now().toISOString();
    const manual = new Set(
      (
        await this.db
          .selectFrom('price_cache')
          .select('unit')
          .where('source', '=', 'manual')
          .execute()
      ).map((r) => r.unit),
    );
    const paxg = quotes.find((q) => q.unit === 'PAXG');
    const all = paxg
      ? [
          ...quotes,
          { unit: 'GOLDG', usdPerUnit: goldGramFromPaxg(paxg.usdPerUnit), source: 'derived-paxg' },
          { unit: 'XAU', usdPerUnit: paxg.usdPerUnit, source: 'derived-paxg' },
        ]
      : quotes;
    for (const q of all) {
      if (manual.has(q.unit) || !isUnitCode(q.unit)) continue;
      const r = await this.db
        .updateTable('price_cache')
        .set({ usd_per_unit: q.usdPerUnit, source: q.source, fetched_at: now })
        .where('unit', '=', q.unit)
        .executeTakeFirst();
      if (Number(r.numUpdatedRows) === 0) {
        await this.db
          .insertInto('price_cache')
          .values({ unit: q.unit, usd_per_unit: q.usdPerUnit, source: q.source, fetched_at: now })
          .execute();
      }
    }
  }

  async lastRun(kind: 'crypto' | 'fiat'): Promise<string | null> {
    return kvGet(this.db, `prices.${kind}.last`);
  }

  async callsThisMonth(): Promise<number> {
    const v = await kvGet(
      this.db,
      `prices.coingecko.calls.${currentMonth(this.clock.now(), 'UTC')}`,
    );
    return v ? Number.parseInt(v, 10) : 0; // not money
  }

  private async countCall() {
    const key = `prices.coingecko.calls.${currentMonth(this.clock.now(), 'UTC')}`;
    await kvSet(
      this.db,
      key,
      String((await this.callsThisMonth()) + 1),
      this.clock.now().toISOString(),
    );
  }

  /** One batched crypto call, at most every 30 min; when not forced, only while the app is in use. */
  async refreshCrypto(opts: { force?: boolean } = {}): Promise<RefreshResult> {
    const providers = this.providers.filter((p) => p.kind === 'crypto');
    if (!providers.length) return 'disabled';
    const now = this.clock.now().getTime();
    if (!opts.force && now - this.lastActivity > ACTIVE_WINDOW_MS) return 'inactive';
    const last = await this.lastRun('crypto');
    if (last && now - Date.parse(last) < CRYPTO_MIN_INTERVAL_MS) return 'too_soon';
    const units = await this.unitsInUse();
    let any = false;
    for (const p of providers) {
      const want = units.filter((u) => p.supports(u));
      if (!want.length) continue;
      any = true;
      try {
        if (p.id === 'coingecko') await this.countCall();
        await this.store(await p.fetch(want));
      } catch (e) {
        this.log.warn({ provider: p.id, err: (e as Error).message }, 'price refresh failed');
        await kvSet(
          this.db,
          'prices.crypto.last',
          new Date(now).toISOString(),
          new Date(now).toISOString(),
        );
        return 'failed';
      }
    }
    await kvSet(
      this.db,
      'prices.crypto.last',
      new Date(now).toISOString(),
      new Date(now).toISOString(),
    );
    return any ? 'refreshed' : 'nothing';
  }

  /** Fiat rates once a day (or when forced and stale). */
  async refreshFiat(opts: { force?: boolean } = {}): Promise<RefreshResult> {
    const providers = this.providers.filter((p) => p.kind === 'fiat');
    if (!providers.length) return 'disabled';
    const now = this.clock.now().getTime();
    const last = await this.lastRun('fiat');
    const units = await this.unitsInUse();
    // A currency added since the last run (e.g. a new display currency) is fetched right away.
    const cached = await this.cachedRates();
    const missing = units.some((u) => !cached[u] && providers.some((p) => p.supports(u)));
    if (!opts.force && !missing && last && now - Date.parse(last) < FIAT_MAX_AGE_MS / 2)
      return 'too_soon';
    try {
      for (const p of providers) {
        const want = units.filter((u) => p.supports(u));
        if (want.length) await this.store(await p.fetch(want));
      }
    } catch (e) {
      this.log.warn({ err: (e as Error).message }, 'fiat refresh failed');
      return 'failed';
    }
    await kvSet(
      this.db,
      'prices.fiat.last',
      new Date(now).toISOString(),
      new Date(now).toISOString(),
    );
    return 'refreshed';
  }

  async setManual(unit: string, usdPerUnit: string) {
    const now = this.clock.now().toISOString();
    await this.db.deleteFrom('price_cache').where('unit', '=', unit).execute();
    await this.db
      .insertInto('price_cache')
      .values({ unit, usd_per_unit: usdPerUnit, source: 'manual', fetched_at: now })
      .execute();
  }

  async clearManual(unit: string) {
    await this.db
      .deleteFrom('price_cache')
      .where('unit', '=', unit)
      .where('source', '=', 'manual')
      .execute();
  }

  /**
   * Rates on the last day of a past month (cached in kv). Missing units are simply absent. Pass the
   * run from `prefetchHistory` so units whose source just failed are not asked again month by month.
   */
  async history(
    month: string,
    units: readonly string[],
    run?: HistoryRun,
  ): Promise<{ rates: Record<string, string>; sources: Record<string, string> }> {
    const [state] = await this.fillHistory([month], units, run);
    const rates: Record<string, string> = {};
    const sources: Record<string, string> = {};
    for (const u of units) {
      if (state!.known.rates[u]) {
        rates[u] = state!.known.rates[u]!;
        sources[u] = state!.known.sources[u]!;
      }
    }
    return { rates, sources };
  }

  /**
   * Fetch the history of many months at once (one range call per source, or per coin), into the
   * per-month cache, so the `history` calls that follow find it there. Returns the run to pass on.
   */
  async prefetchHistory(months: readonly string[], units: readonly string[]): Promise<HistoryRun> {
    const run: HistoryRun = { failed: new Set() };
    await this.fillHistory(months, units, run);
    return run;
  }

  private async fillHistory(months: readonly string[], units: readonly string[], run?: HistoryRun) {
    const today = this.clock.now().toISOString().slice(0, 10);
    // A miss is remembered for a day, so a month with no history is not asked on every request,
    // but a temporary failure or a source set up later gets another try.
    const retryBefore = new Date(this.clock.now().getTime() - 24 * 60 * 60 * 1000).toISOString();
    const states: MonthHistory[] = [];
    for (const month of new Set(months)) {
      const key = `prices.history.${month}`;
      const cached = await kvGet(this.db, key);
      const known: MonthHistory['known'] = cached ? JSON.parse(cached) : { rates: {}, sources: {} };
      const tried: Record<string, string> =
        known.tried && !Array.isArray(known.tried) ? known.tried : {};
      const missing = units.filter(
        (u) => u !== 'USD' && !known.rates[u] && !(tried[u] && tried[u]! > retryBefore),
      );
      const [y, m] = month.split('-').map(Number) as [number, number];
      const lastDay = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
      const want =
        (missing.includes('GOLDG') || missing.includes('XAU')) && !missing.includes('PAXG')
          ? [...missing, 'PAXG']
          : missing;
      states.push({
        key,
        known,
        tried,
        want,
        date: lastDay < today ? lastDay : today,
        answered: new Set(),
      });
    }
    const open = states.filter((s) => s.want.length);
    for (const p of this.providers) {
      if (!p.history && !p.historyRange) continue;
      // Per unit, the dates this source can be asked for (inside its window, not just failed).
      const asks = new Map<MonthHistory, string[]>();
      const want: Record<string, string[]> = {};
      const oldest = p.historyWindowDays
        ? new Date(Date.parse(today) - p.historyWindowDays * 86_400_000).toISOString().slice(0, 10)
        : '';
      for (const s of open) {
        const forP = s.want.filter(
          (u) => p.supports(u) && s.date >= oldest && !run?.failed.has(`${p.id}|${u}`),
        );
        if (!forP.length) continue;
        asks.set(s, forP);
        for (const u of forP) (want[u] ??= []).push(s.date);
      }
      if (!asks.size) continue;
      let res: HistoryRange;
      try {
        res = p.historyRange ? await p.historyRange(want) : await this.perDate(p, want);
      } catch (e) {
        this.log.warn({ provider: p.id, err: (e as Error).message }, 'rate history failed');
        res = { quotes: {}, failed: Object.keys(want) };
      }
      if (res.failed.length)
        this.log.warn({ provider: p.id, units: res.failed }, 'rate history failed');
      for (const u of res.failed) run?.failed.add(`${p.id}|${u}`);
      for (const [s, forP] of asks) {
        for (const q of res.quotes[s.date] ?? []) {
          if (!forP.includes(q.unit)) continue;
          s.known.rates[q.unit] = q.usdPerUnit;
          s.known.sources[q.unit] = q.source;
        }
        // A unit whose call failed was not answered: it is asked again next time.
        for (const u of forP) if (!res.failed.includes(u)) s.answered.add(u);
      }
    }
    const at = this.clock.now().toISOString();
    for (const s of open) {
      // Gold per gram and per ounce come from PAXG, so they were answered when PAXG was.
      if (s.answered.has('PAXG')) {
        s.answered.add('GOLDG');
        s.answered.add('XAU');
      }
      // Only units some source answered for count as tried; unsupported ones are asked again.
      for (const u of s.want) if (s.answered.has(u) && !s.known.rates[u]) s.tried[u] = at;
      s.known.tried = s.tried;
      if (s.known.rates.PAXG && !s.known.rates.GOLDG) {
        s.known.rates.GOLDG = goldGramFromPaxg(s.known.rates.PAXG);
        s.known.sources.GOLDG = 'derived-paxg';
      }
      if (s.known.rates.PAXG && !s.known.rates.XAU) {
        s.known.rates.XAU = s.known.rates.PAXG;
        s.known.sources.XAU = 'derived-paxg';
      }
      await kvSet(this.db, s.key, JSON.stringify(s.known), at);
    }
    return states;
  }

  /** A source with only `history`: one call per date, like before. */
  private async perDate(p: PriceProvider, want: Record<string, string[]>): Promise<HistoryRange> {
    const byDate = new Map<string, string[]>();
    for (const [u, dates] of Object.entries(want))
      for (const d of dates) byDate.set(d, [...(byDate.get(d) ?? []), u]);
    const out: HistoryRange = { quotes: {}, failed: [] };
    for (const [date, us] of byDate) {
      try {
        out.quotes[date] = await p.history!(us, date);
      } catch (e) {
        this.log.warn({ provider: p.id, err: (e as Error).message }, 'rate history failed');
        for (const u of us) if (!out.failed.includes(u)) out.failed.push(u);
      }
    }
    return out;
  }

  /** Job entry: crypto while active, fiat when a day old. */
  async tick() {
    await this.refreshCrypto();
    const last = await this.lastRun('fiat');
    if (!last || this.clock.now().getTime() - Date.parse(last) > FIAT_MAX_AGE_MS)
      await this.refreshFiat({ force: true });
  }

  get timeZone() {
    return this.tz;
  }
}
