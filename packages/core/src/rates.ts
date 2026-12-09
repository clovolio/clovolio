/**
 * Rates use a USD pivot: every unit has `usd_per_unit` (IDR included). Any base or display
 * currency is derived at read time, so changing the base currency never rewrites history.
 */
import { type DecimalString, dec, isZero, toDecimalString } from './money.ts';

const CONVERT_PLACES = 18;

export type UsdRates = Readonly<Record<string, DecimalString>>;

export class MissingRateError extends Error {
  readonly unit: string;
  constructor(unit: string) {
    super(`No rate for ${unit}`);
    this.name = 'MissingRateError';
    this.unit = unit;
  }
}

function rateOf(unit: string, rates: UsdRates): DecimalString {
  if (unit === 'USD') return rates.USD ?? '1';
  const r = rates[unit] ?? (unit === 'XAU' ? troyOunceRate(rates) : undefined);
  if (r === undefined || isZero(r)) throw new MissingRateError(unit);
  return r;
}

/** Convert `amount` of `from` into `to`. Same unit and zero amounts need no rate. */
export function convert(
  amount: DecimalString,
  from: string,
  to: string,
  rates: UsdRates,
): DecimalString {
  if (from === to || isZero(amount)) return toDecimalString(dec(amount));
  const usd = dec(amount).times(dec(rateOf(from, rates)));
  // Round away the tail that 1/x pivot rates leave (8249999.999... -> 8250000); 18 places is far
  // beyond any unit's precision.
  return toDecimalString(usd.dividedBy(dec(rateOf(to, rates))).toDecimalPlaces(CONVERT_PLACES));
}

/** Rate entry "1 USD = n BASE" → usd_per_unit of the base currency. */
export function usdPerBaseFromUsd(basePerUsd: DecimalString): DecimalString {
  return toDecimalString(dec('1').dividedBy(dec(basePerUsd)));
}

/** Rate entry "1 UNIT = n BASE" → usd_per_unit of UNIT, given the base's usd_per_unit. */
export function usdPerUnitFromBase(
  basePerUnitValue: DecimalString,
  usdPerBase: DecimalString,
): DecimalString {
  return toDecimalString(dec(basePerUnitValue).times(dec(usdPerBase)));
}

/** usd_per_unit → "1 UNIT = n BASE" for display and editing. */
export function basePerUnit(usdPerUnit: DecimalString, usdPerBase: DecimalString): DecimalString {
  return toDecimalString(
    dec(usdPerUnit).dividedBy(dec(usdPerBase)).toDecimalPlaces(CONVERT_PLACES),
  );
}

/**
 * Units that need a frozen usd_per_unit for a check-in: every unit in use plus the base,
 * unless everything is in the base. USD is the pivot and is always 1.
 */
export function requiredRateUnits(unitsInUse: readonly string[], base: string): string[] {
  const units = new Set(unitsInUse);
  if ([...units].every((u) => u === base)) return [];
  units.add(base);
  units.delete('USD');
  return [...units].sort();
}

/** Grams in one troy ounce (PAXG is 1 troy oz of gold). */
export const GRAMS_PER_TROY_OUNCE = '31.1034768';

/** usd_per_unit of a troy ounce (XAU) from PAXG or XAUT (one ounce each), else from gold grams. */
function troyOunceRate(rates: UsdRates): DecimalString | undefined {
  const coin = rates.PAXG ?? rates.XAUT;
  if (coin) return coin;
  if (rates.GOLDG) return toDecimalString(dec(rates.GOLDG).times(dec(GRAMS_PER_TROY_OUNCE)));
  return undefined;
}

/** usd_per_unit of GOLDG (1 g of gold) from the PAXG price. */
export function goldGramFromPaxg(usdPerPaxg: DecimalString): DecimalString {
  return toDecimalString(
    dec(usdPerPaxg).dividedBy(dec(GRAMS_PER_TROY_OUNCE)).toDecimalPlaces(CONVERT_PLACES),
  );
}

/** Merge rate layers (e.g. cache, then history, then manual); later layers win; blanks are skipped. */
export function mergeRates(
  ...layers: (Readonly<Record<string, DecimalString>> | undefined)[]
): Record<string, DecimalString> {
  const out: Record<string, DecimalString> = {};
  for (const layer of layers) {
    if (!layer) continue;
    for (const [k, v] of Object.entries(layer)) if (v) out[k] = v;
  }
  return out;
}

/** A rate as people read it: whole numbers from 1,000, two places from 1, eight places below 1. */
export function roundRate(value: DecimalString): DecimalString {
  const abs = dec(value).abs();
  const places = abs.gte(1000) ? 0 : abs.gte(1) ? 2 : 8;
  return toDecimalString(dec(value).toDecimalPlaces(places, 4));
}
