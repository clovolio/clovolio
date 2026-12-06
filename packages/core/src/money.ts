/**
 * Money helpers on decimal.js. Amounts and rates travel as canonical decimal strings
 * ("1500000.5", never "1.5e6") and are only ever computed here, never with JS floats.
 */
import { Decimal } from 'decimal.js';

/** A canonical decimal string: optional minus, digits, optional fraction. No grouping, no exponent. */
export type DecimalString = string;

export type Locale = 'en' | 'id';

const D = Decimal.clone({
  precision: 40,
  rounding: Decimal.ROUND_HALF_UP,
  toExpNeg: -1e9,
  toExpPos: 1e9,
});
export type Dec = InstanceType<typeof D>;

const CANONICAL = /^-?\d+(\.\d+)?$/;

export function isDecimalString(s: string): boolean {
  return CANONICAL.test(s);
}

/** Wrap a canonical decimal string (or Decimal) as a Decimal. Throws on anything else. */
export function dec(v: DecimalString | Dec): Dec {
  if (typeof v === 'string') {
    if (!CANONICAL.test(v) && !/^-?\d+(\.\d+)?e[-+]?\d+$/i.test(v)) {
      throw new TypeError(`Not a decimal string: ${JSON.stringify(v)}`);
    }
    return new D(v);
  }
  return v;
}

/** Canonical string: no exponent, no trailing zeros, no "-0". */
export function toDecimalString(d: Dec): DecimalString {
  if (d.isZero()) return '0';
  let s = d.toFixed();
  if (s.includes('.')) s = s.replace(/0+$/, '').replace(/\.$/, '');
  return s;
}

export const add = (a: DecimalString, b: DecimalString): DecimalString =>
  toDecimalString(dec(a).plus(dec(b)));
export const sub = (a: DecimalString, b: DecimalString): DecimalString =>
  toDecimalString(dec(a).minus(dec(b)));
export const mul = (a: DecimalString, b: DecimalString): DecimalString =>
  toDecimalString(dec(a).times(dec(b)));

/** Divide, rounded half up to `decimals` places (default: full precision). */
export function div(a: DecimalString, b: DecimalString, decimals?: number): DecimalString {
  const q = dec(a).dividedBy(dec(b));
  return toDecimalString(decimals === undefined ? q : q.toDecimalPlaces(decimals, D.ROUND_HALF_UP));
}

export function sum(values: readonly DecimalString[]): DecimalString {
  let t = new D(0);
  for (const v of values) t = t.plus(dec(v));
  return toDecimalString(t);
}

/** -1, 0 or 1. */
export function cmp(a: DecimalString, b: DecimalString): -1 | 0 | 1 {
  return dec(a).comparedTo(dec(b)) as -1 | 0 | 1;
}

export const isZero = (a: DecimalString): boolean => dec(a).isZero();
export const isNegative = (a: DecimalString): boolean => dec(a).isNegative() && !dec(a).isZero();

/** Round half up (away from zero) to `decimals` places. */
export function roundTo(a: DecimalString, decimals: number): DecimalString {
  return toDecimalString(dec(a).toDecimalPlaces(decimals, D.ROUND_HALF_UP));
}

/** Integer percent of part/whole, clamped to 0..max, rounded half up. 0 whole → 100. */
export function percent(part: DecimalString, whole: DecimalString, max = 100): number {
  if (dec(whole).isZero()) return 100;
  const p = dec(part).dividedBy(dec(whole)).times(100).toDecimalPlaces(0, D.ROUND_HALF_UP);
  return Math.max(0, Math.min(max, p.toNumber())); // not money
}

/**
 * Parse what a person typed into an amount field. Accepts grouping and decimal marks for the
 * locale ("1,500,000.50" in en, "1.500.000,50" in id) and is lenient with a lone other mark
 * ("0.05" in id, "0,05" in en). Empty means zero. Returns null when it cannot be read.
 */
export function parseAmount(input: string, locale: Locale): DecimalString | null {
  let s = input.replace(/[\s ]/g, '').replace(/^(Rp|\$|S\$|€|£|¥)/i, '');
  if (s === '') return '0';
  let sign = '';
  if (s.startsWith('-') || s.startsWith('−')) {
    sign = '-';
    s = s.slice(1);
  }
  const group = locale === 'id' ? '.' : ',';
  const decimal = locale === 'id' ? ',' : '.';
  if (!/^[\d.,]+$/.test(s)) return null;

  let intPart = s;
  let frac = '';
  if (s.includes(decimal)) {
    const parts = s.split(decimal);
    if (parts.length !== 2) return null;
    [intPart, frac] = parts as [string, string];
    if (frac.includes(group)) return null;
  } else if (s.includes(group)) {
    const parts = s.split(group);
    const grouped =
      parts.length > 1 && parts.slice(1).every((p) => p.length === 3) && parts[0]!.length > 0;
    if (!grouped) {
      // A lone "other" mark with a non-3 digit tail is read as a decimal mark ("0,05" in en).
      if (parts.length !== 2) return null;
      [intPart, frac] = parts as [string, string];
    }
  }
  intPart = intPart.split(group).join('');
  if (!/^\d*$/.test(intPart) || !/^\d*$/.test(frac) || (intPart === '' && frac === '')) return null;
  return toDecimalString(new D(`${sign}${intPart || '0'}${frac ? '.' + frac : ''}`));
}
