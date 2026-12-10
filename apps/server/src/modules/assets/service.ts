/** Illiquid assets: their value in a month, converted to the base currency, computed in core. */
import type { Kysely } from 'kysely';
import {
  type AssetSpec,
  MissingRateError,
  add,
  assetValueAt,
  convert,
  getUnit,
  growthFactors,
  mergeRates,
} from '@clovolio/core';
import type { Database } from '@clovolio/db';

type Db = Kysely<Database>;

export interface LoadedAsset extends AssetSpec {
  id: string;
  name: string;
  kind: string;
  currency: string;
  sort: number;
  version: number;
  values: { id: string; month: string; value: string; source: string }[];
}

export async function loadAssets(db: Db, householdId: string): Promise<LoadedAsset[]> {
  const [assets, values] = await Promise.all([
    db
      .selectFrom('assets')
      .selectAll()
      .where('household_id', '=', householdId)
      .orderBy('sort')
      .orderBy('acquired_month')
      .orderBy('id')
      .execute(),
    db
      .selectFrom('asset_values')
      .selectAll()
      .where('household_id', '=', householdId)
      .orderBy('month')
      .execute(),
  ]);
  return assets.map((a) => ({
    id: a.id,
    name: a.name,
    kind: a.kind,
    currency: a.currency,
    ratePct: a.rate_pct,
    acquiredMonth: a.acquired_month,
    soldMonth: a.sold_month,
    sort: a.sort,
    version: a.version,
    values: values
      .filter((v) => v.asset_id === a.id)
      .map((v) => ({ id: v.id, month: v.month, value: v.value, source: v.source })),
  }));
}

/** One asset's value in a month, in its own currency (rounded to the currency's decimals). */
export function valueAt(
  a: LoadedAsset,
  month: string,
  memo?: ReturnType<typeof growthFactors>,
): string | null {
  return assetValueAt(a, month, getUnit(a.currency).decimals, memo);
}

/**
 * Illiquid assets per month in the base currency. Each month converts with its own frozen rates
 * when that month was saved, else the price cache; an asset whose rate is missing is left out.
 */
export function illiquidByMonth(
  assets: readonly LoadedAsset[],
  months: readonly string[],
  base: string,
  monthRates: (month: string) => Record<string, string> | undefined,
  cache: Record<string, string>,
): Record<string, string> {
  const out: Record<string, string> = {};
  const memo = growthFactors(); // one power per (rate, months since record) pair
  for (const m of months) {
    const rates = mergeRates(cache, monthRates(m));
    let total = '0';
    for (const a of assets) {
      const v = valueAt(a, m, memo);
      if (v === null) continue;
      try {
        total = add(total, convert(v, a.currency, base, rates));
      } catch (e) {
        if (!(e instanceof MissingRateError)) throw e;
      }
    }
    out[m] = total;
  }
  return out;
}
