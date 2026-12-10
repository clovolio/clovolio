/** Timeline (liquid, illiquid assets, life events) and illiquid totals, computed in core. */
import type { Kysely } from 'kysely';
import { type AssetClass, MissingRateError, cmp, snapshotTotals, timeline } from '@clovolio/core';
import type { Database } from '@clovolio/db';
import { findHousehold } from '../auth/repo.ts';
import { listHoldings } from '../platforms/repo.ts';
import { savedSnapshots } from '../checkins/repo.ts';
import { illiquidByMonth, loadAssets, valueAt } from '../assets/service.ts';
import type { PriceService } from '../prices/service.ts';
import { totalsCache } from './totals-cache.ts';

type Db = Kysely<Database>;

export async function buildTimeline(db: Db, prices: PriceService, householdId: string) {
  const [hh, holdings, saved, events, history, cache, assets] = await Promise.all([
    findHousehold(db, householdId),
    listHoldings(db, householdId),
    savedSnapshots(db, householdId),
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
    loadAssets(db, householdId),
  ]);
  const base = hh.base_currency;
  const placed = holdings.map((h) => ({
    id: h.id,
    platformId: h.platform_id,
    assetClass: h.asset_class as AssetClass,
    unit: h.unit,
  }));
  const snaps = new Map(saved.map((s) => [s.month, s]));
  // A cached total is valid for the same check-in version, base currency and holding setup.
  const cached = totalsCache(db);
  const setup = `${base}|${placed.map((h) => `${h.id}:${h.platformId}:${h.assetClass}:${h.unit}`).join(',')}`;
  const months = [];
  const live = new Set<string>();
  for (const s of saved) {
    const key = `${householdId}|${s.id}|${s.version}|${setup}`;
    live.add(key);
    let total: string | null;
    if (cached.has(key)) total = cached.get(key)!;
    else {
      total = null;
      try {
        total = snapshotTotals(placed, s.values, s.rates, base).total;
      } catch (e) {
        if (!(e instanceof MissingRateError)) throw e;
      }
      cached.set(key, total);
    }
    months.push({ month: s.month, total });
  }
  // Drop this household's entries for versions that no longer exist, so the map stays small.
  for (const key of cached.keys())
    if (key.startsWith(`${householdId}|`) && !live.has(key)) cached.delete(key);
  const illiquid = illiquidByMonth(
    assets,
    months.map((m) => m.month),
    base,
    (m) => snaps.get(m)?.rates,
    cache,
  );
  const lifeEvents = events.map((e) => ({ id: e.id, month: e.month, name: e.name }));
  // Lowered floors show as markers.
  const loweredFloors = history
    .filter(
      (h) => h.kind === 'floor' && h.old_value && h.new_value && cmp(h.new_value, h.old_value) < 0,
    )
    .map((h) => ({ month: h.month, goalName: h.name, from: h.old_value!, to: h.new_value! }));
  return {
    baseCurrency: base,
    ...timeline({ months, lifeEvents, illiquid, loweredFloors }),
  };
}

/** Illiquid assets held in a month, in the base currency, and how many (for the summary strip). */
export async function illiquidTotals(
  db: Db,
  prices: PriceService,
  householdId: string,
  base: string,
  month: string,
  monthRates: Record<string, string> | undefined,
) {
  const [assets, cache] = await Promise.all([loadAssets(db, householdId), prices.cachedRates()]);
  const held = assets.filter((a) => valueAt(a, month) !== null);
  const total = illiquidByMonth(held, [month], base, () => monthRates, cache)[month] ?? '0';
  return { total, count: held.length };
}
