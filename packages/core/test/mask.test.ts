import { describe, expect, it } from 'vitest';
import { PERCENT_UNIT, percentOf } from '../src/mask.ts';
import { formatMoney } from '../src/format.ts';

describe('percentOf (viewer masking)', () => {
  it('expresses an amount as a percent of a reference, one decimal', () => {
    expect(percentOf('31000000', '40000000')).toBe('77.5');
    expect(percentOf('40000000', '40000000')).toBe('100');
    expect(percentOf('1', '3')).toBe('33.3');
    expect(percentOf('-2', '8')).toBe('-25');
    expect(percentOf(null, '8')).toBeNull();
  });
  it('a zero or missing reference gives 0, never the amount', () => {
    expect(percentOf('123', '0')).toBe('0');
    expect(percentOf('123', null)).toBe('0');
  });
  it('formats percent values', () => {
    expect(formatMoney('77.5', PERCENT_UNIT, 'en')).toBe('77.5%');
    expect(formatMoney('77.5', PERCENT_UNIT, 'id')).toBe('77,5%');
    expect(formatMoney('-25', PERCENT_UNIT, 'en')).toBe('−25%');
  });
});
