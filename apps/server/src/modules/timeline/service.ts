/** Timeline and life-event totals, computed in core from saved check-ins. */
import type { Kysely } from 'kysely';
import {
  type AssetClass,
  MissingRateError,
  cmp,
  convert,
  isZero,
  mergeRates,
  snapshotTotals,
  sum,
  timeline,
} from '@clovolio/core';
import type { Database } from '@clovolio/db';
import { findHousehold } from '../auth/repo.ts';
import { listHoldings } from '../platforms/repo.ts';
import { getSnapshot } from '../checkins/repo.ts';
import type { PriceService } from '../prices/service.ts';

type Db = Kysely<Database>;

export async function buildTimeline(db: Db, prices: PriceService, householdId: string) {
  const [hh, holdings, checkins, events, history, cache] = await Promise.all([
    findHousehold(db, householdId),
    listHoldings(db, householdId),
    db
      .selectFrom('checkins')
      .select('month')
      .where('household_id', '=', householdId)
      .where('status', '=', 'saved')
      .orderBy('month')
      .execute(),
    db.selectFrom('life_events').selectAll().where('household_id', '=', householdId).execute(),
    db
      .selectFrom('goal_history')
      .innerJoin('goals', 'goals.id', 'goal_history.goal_id')
      .select([
        'goal_history.month',
        'goal_history.old_value',
        'goal_history.new_value',
        'goals.name',
        'goals.kind',
      ])
      .where('goal_history.household_id', '=', householdId)
      .where('goal_history.field', '=', 'amount')
      .execute(),
    prices.cachedRates(),
  ]);
  const base = hh.base_currency;
  const placed = holdings.map((h) => ({
    id: h.id,
    platformId: h.platform_id,
    assetClass: h.asset_class as AssetClass,
    unit: h.unit,
  }));
  const snaps = new Map<string, Awaited<ReturnType<typeof getSnapshot>>>();
  const months = [];
  for (const c of checkins) {
    const s = await getSnapshot(db, householdId, c.month);
    snaps.set(c.month, s);
    let total: string | null = null;
    try {
      total = snapshotTotals(placed, s!.values, s!.rates, base).total;
    } catch (e) {
      if (!(e instanceof MissingRateError)) throw e;
    }
    months.push({ month: c.month, total });
  }
  // Life events convert with their own month's frozen rates when that month was saved, else the cache.
  const lifeEvents = [];
  const unconverted: string[] = [];
  for (const e of events) {
    try {
      lifeEvents.push({
        id: e.id,
        month: e.month,
        name: e.name,
        category: e.category,
        amountBase: convert(
          e.amount,
          e.currency,
          base,
          mergeRates(cache, snaps.get(e.month)?.rates),
        ),
      });
    } catch (err) {
      if (!(err instanceof MissingRateError)) throw err;
      unconverted.push(e.id);
    }
  }
  // Lowered floors show as markers.
  const loweredFloors = history
    .filter(
      (h) => h.kind === 'floor' && h.old_value && h.new_value && cmp(h.new_value, h.old_value) < 0,
    )
    .map((h) => ({ month: h.month, goalName: h.name, from: h.old_value!, to: h.new_value! }));
  return { baseCurrency: base, ...timeline({ months, lifeEvents, loweredFloors }), unconverted };
}

/** Total and count of life events in the base currency (for the summary strip). */
export async function lifeTotals(db: Db, prices: PriceService, householdId: string, base: string) {
  const [events, cache] = await Promise.all([
    db
      .selectFrom('life_events')
      .select(['month', 'amount', 'currency'])
      .where('household_id', '=', householdId)
      .execute(),
    prices.cachedRates(),
  ]);
  const parts: string[] = [];
  const monthRates = new Map<string, Record<string, string>>();
  for (const e of events) {
    if (e.currency !== base && !monthRates.has(e.month))
      monthRates.set(e.month, (await getSnapshot(db, householdId, e.month))?.rates ?? {});
    try {
      parts.push(convert(e.amount, e.currency, base, mergeRates(cache, monthRates.get(e.month))));
    } catch (err) {
      if (!(err instanceof MissingRateError)) throw err;
    }
  }
  // Facts (amount 0) mark a month but are not money put into life.
  return { total: sum(parts), count: events.filter((e) => !isZero(e.amount)).length };
}
