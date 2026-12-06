/**
 * Viewer masking (doc 01 §7.2): when the owner hides amounts, the server sends every amount as a
 * percent of a reference (a goal's target, the timeline's largest month) with the unit "%".
 */
import { type DecimalString, dec, toDecimalString } from './money.ts';

export const PERCENT_UNIT = '%';

/** `value` as a percent of `reference`, one decimal, half up. A zero reference gives 0. */
export function percentOf(value: DecimalString, reference: DecimalString | null): DecimalString;
export function percentOf(value: null, reference: DecimalString | null): null;
export function percentOf(
  value: DecimalString | null,
  reference: DecimalString | null,
): DecimalString | null;
export function percentOf(
  value: DecimalString | null,
  reference: DecimalString | null,
): DecimalString | null {
  if (value === null) return null;
  if (reference === null || dec(reference).isZero()) return '0';
  return toDecimalString(
    dec(value).times(100).dividedBy(dec(reference).abs()).toDecimalPlaces(1, 4), // 4 = ROUND_HALF_UP
  );
}
