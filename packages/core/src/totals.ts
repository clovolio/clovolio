/** Snapshot totals: liquid net worth, by class, by platform, change (doc 01 §7.3, §7.6). */
import { type DecimalString, dec, isZero, percent, sub, sum, toDecimalString } from './money.ts';
import { type UsdRates, convert } from './rates.ts';
import { ASSET_CLASSES, type AssetClass } from './units.ts';

export interface PlacedHolding {
  id: string;
  platformId: string;
  assetClass: AssetClass;
  unit: string;
}

export interface SnapshotTotals {
  total: DecimalString;
  byClass: Partial<Record<AssetClass, DecimalString>>;
  byPlatform: Record<string, DecimalString>;
}

export function snapshotTotals(
  holdings: readonly PlacedHolding[],
  values: Readonly<Record<string, DecimalString>>,
  rates: UsdRates,
  base: string,
): SnapshotTotals {
  const cls: Partial<Record<AssetClass, DecimalString[]>> = {};
  const plat: Record<string, DecimalString[]> = {};
  const all: DecimalString[] = [];
  for (const h of holdings) {
    const v = values[h.id];
    if (v === undefined) continue;
    const inBase = convert(v, h.unit, base, rates);
    all.push(inBase);
    (cls[h.assetClass] ??= []).push(inBase);
    (plat[h.platformId] ??= []).push(inBase);
  }
  const byClass: Partial<Record<AssetClass, DecimalString>> = {};
  for (const [k, list] of Object.entries(cls)) byClass[k as AssetClass] = sum(list);
  const byPlatform: Record<string, DecimalString> = {};
  for (const [k, list] of Object.entries(plat)) byPlatform[k] = sum(list);
  return { total: sum(all), byClass, byPlatform };
}

export interface AllocationRow {
  assetClass: AssetClass;
  value: DecimalString;
  pct: number;
}

/** Every class in catalog order with its value and share of the total. */
export function allocation(byClass: Partial<Record<AssetClass, DecimalString>>): AllocationRow[] {
  const total = sum(Object.values(byClass));
  return ASSET_CLASSES.map((c) => {
    const value = byClass[c] ?? '0';
    return { assetClass: c, value, pct: isZero(total) ? 0 : percent(value, total) };
  });
}

/** Change vs the previous month; pct has one decimal, null when the previous total is zero. */
export function change(
  current: DecimalString,
  previous: DecimalString | null,
): { abs: DecimalString; pct: DecimalString | null } | null {
  if (previous === null) return null;
  const abs = sub(current, previous);
  if (isZero(previous)) return { abs, pct: null };
  const pct = dec(abs).dividedBy(dec(previous)).times(100).toDecimalPlaces(1);
  return { abs, pct: toDecimalString(pct) };
}
