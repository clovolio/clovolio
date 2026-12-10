/**
 * Illiquid assets (a house, a car, a business share): owned, but not money that can be spent soon.
 * Each has recorded values (the purchase, then yearly checks or typed values) and a yearly rate;
 * between records the value grows or shrinks at that rate, month by month. They never count in
 * goals, which measure liquid money only.
 */
import { type DecimalString, type Dec, dec, toDecimalString } from './money.ts';
import { type Month, addMonths, compareMonths, monthsBetween } from './months.ts';

export const ASSET_KINDS = ['property', 'vehicle', 'business', 'other'] as const;
export type AssetKind = (typeof ASSET_KINDS)[number];

/** Default yearly change in percent for a new asset of each kind; every asset can set its own. */
export const DEFAULT_ASSET_RATES: Readonly<Record<AssetKind, DecimalString>> = Object.freeze({
  property: '5',
  vehicle: '-15',
  business: '0',
  other: '0',
});

export function isAssetKind(k: string): k is AssetKind {
  return (ASSET_KINDS as readonly string[]).includes(k);
}

/** Months between recorded values before a yearly check is due. */
export const ASSET_CHECK_MONTHS = 12;

export interface AssetSpec {
  acquiredMonth: Month;
  /** Yearly change in percent ("-15" loses 15 % a year). */
  ratePct: DecimalString;
  /** The asset has no value from this month on. */
  soldMonth: Month | null;
  /** Recorded values: the purchase, yearly checks and typed values. */
  values: readonly { month: Month; value: DecimalString }[];
}

function latestRecord(asset: AssetSpec, month: Month) {
  let best: { month: Month; value: DecimalString } | null = null;
  for (const v of asset.values)
    if (compareMonths(v.month, month) <= 0 && (!best || compareMonths(v.month, best.month) > 0))
      best = v;
  return best;
}

/** Growth factors by (yearly rate, months since the last record); share one across many calls. */
export const growthFactors = (): Map<string, Dec> => new Map();

/**
 * The asset's value in a month, in its own currency, or null before it was bought or once sold.
 * Pass a `growthFactors()` map to compute each power once per (rate, months) pair.
 */
export function assetValueAt(
  asset: AssetSpec,
  month: Month,
  decimals = 0,
  memo?: Map<string, Dec>,
): DecimalString | null {
  if (compareMonths(month, asset.acquiredMonth) < 0) return null;
  if (asset.soldMonth && compareMonths(month, asset.soldMonth) >= 0) return null;
  const from = latestRecord(asset, month);
  if (!from) return null;
  const elapsed = monthsBetween(from.month, month);
  const key = `${asset.ratePct}|${elapsed}`;
  let factor = memo?.get(key);
  if (!factor) {
    const years = dec(String(elapsed)).dividedBy(dec('12'));
    factor = dec('1')
      .plus(dec(asset.ratePct).dividedBy(dec('100')))
      .pow(years);
    memo?.set(key, factor);
  }
  return toDecimalString(dec(from.value).times(factor).toDecimalPlaces(decimals, 4));
}

/** A yearly check is due when the latest recorded value is a year old or more. */
export function assetCheckDue(asset: AssetSpec, month: Month): boolean {
  if (asset.soldMonth && compareMonths(month, asset.soldMonth) >= 0) return false;
  const last = latestRecord(asset, month);
  return !!last && compareMonths(addMonths(last.month, ASSET_CHECK_MONTHS), month) <= 0;
}
