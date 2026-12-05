import { describe, expect, it } from 'vitest';
import {
  add,
  cmp,
  dec,
  div,
  isDecimalString,
  isZero,
  mul,
  parseAmount,
  roundTo,
  sub,
  sum,
  toDecimalString,
} from '../src/money.ts';

describe('isDecimalString', () => {
  it('accepts canonical decimals', () => {
    for (const s of ['0', '12', '-3', '0.5', '1500000.25', '0.00000001']) {
      expect(isDecimalString(s)).toBe(true);
    }
  });
  it('rejects anything else', () => {
    for (const s of ['', '1,000', '1e5', '.5', '5.', 'abc', ' 1', '--1', '1.2.3']) {
      expect(isDecimalString(s)).toBe(false);
    }
  });
});

describe('arithmetic', () => {
  it('has no float errors', () => {
    expect(add('0.1', '0.2')).toBe('0.3');
    expect(sub('1', '0.9')).toBe('0.1');
    expect(mul('0.07', '100')).toBe('7');
    expect(div('1', '3', 10)).toBe('0.3333333333');
  });
  it('sums lists, empty is zero', () => {
    expect(sum([])).toBe('0');
    expect(sum(['1.1', '2.2', '3.3'])).toBe('6.6');
  });
  it('compares', () => {
    expect(cmp('2', '10')).toBe(-1);
    expect(cmp('10', '2')).toBe(1);
    expect(cmp('2.0', '2')).toBe(0);
    expect(isZero('0.000')).toBe(true);
    expect(isZero('0.001')).toBe(false);
  });
  it('rounds half up to decimals', () => {
    expect(roundTo('1.005', 2)).toBe('1.01');
    expect(roundTo('1234567.5', 0)).toBe('1234568');
    expect(roundTo('-1.5', 0)).toBe('-2');
  });
  it('never uses exponent notation and trims zeros', () => {
    expect(toDecimalString(dec('1e21'))).toBe('1000000000000000000000');
    expect(toDecimalString(dec('1e-9'))).toBe('0.000000001');
    expect(toDecimalString(dec('2.5000'))).toBe('2.5');
    expect(toDecimalString(dec('-0'))).toBe('0');
  });
  it('dec rejects invalid strings', () => {
    expect(() => dec('1,000')).toThrow();
  });
});

describe('parseAmount', () => {
  it('parses English input', () => {
    expect(parseAmount('1,500,000', 'en')).toBe('1500000');
    expect(parseAmount('1,500,000.50', 'en')).toBe('1500000.5');
    expect(parseAmount(' 0.016 ', 'en')).toBe('0.016');
    expect(parseAmount('Rp 2,000', 'en')).toBe('2000');
    expect(parseAmount('0,05', 'en')).toBe('0.05');
  });
  it('parses Indonesian input', () => {
    expect(parseAmount('1.500.000', 'id')).toBe('1500000');
    expect(parseAmount('1.500.000,5', 'id')).toBe('1500000.5');
    expect(parseAmount('0,016', 'id')).toBe('0.016');
    expect(parseAmount('0.05', 'id')).toBe('0.05');
  });
  it('treats empty as zero and garbage as null', () => {
    expect(parseAmount('', 'en')).toBe('0');
    expect(parseAmount('   ', 'id')).toBe('0');
    expect(parseAmount('abc', 'en')).toBeNull();
    expect(parseAmount('1.2.3', 'en')).toBeNull();
    expect(parseAmount('1,2,3', 'id')).toBeNull();
    expect(parseAmount('-5', 'en')).toBe('-5');
  });
});

describe('edge cases', () => {
  it('dec passes Decimals through and accepts exponent strings from decimal.js', () => {
    const d = dec('2');
    expect(dec(d)).toBe(d);
    expect(toDecimalString(dec('1.5e3'))).toBe('1500');
  });
  it('isNegative ignores zero', async () => {
    const { isNegative, percent } = await import('../src/money.ts');
    expect(isNegative('-0.01')).toBe(true);
    expect(isNegative('0')).toBe(false);
    expect(isNegative('3')).toBe(false);
    expect(percent('5', '0')).toBe(100);
    expect(percent('-5', '10')).toBe(0);
    expect(percent('50', '10')).toBe(100);
    expect(percent('50', '10', 500)).toBe(500);
  });
  it('rejects odd groupings', () => {
    expect(parseAmount('1,2', 'id')).toBe('1.2');
    expect(parseAmount('1.000,00,0', 'id')).toBeNull();
    expect(parseAmount('1,000.5,0', 'en')).toBeNull();
    expect(parseAmount('1.50,000', 'en')).toBeNull();
    expect(parseAmount('1,2,34', 'en')).toBeNull();
    expect(parseAmount('.', 'en')).toBeNull();
    expect(parseAmount('−1,000', 'en')).toBe('-1000');
  });
});
