import { describe, expect, it } from 'vitest';
import { priceFreshness } from './price-status.ts';

const rate = (ageMinutes: number, manual = false) => ({ ageMinutes, manual });

describe('priceFreshness', () => {
  it('stays quiet while the freshest automatic price is under two hours old', () => {
    expect(priceFreshness([rate(22), rate(600)])).toEqual({ age: 22, show: false });
    expect(priceFreshness([rate(120)])).toEqual({ age: 120, show: false });
  });
  it('speaks up when prices are older than two hours', () => {
    expect(priceFreshness([rate(121)])).toEqual({ age: 121, show: true });
  });
  it('speaks up when no price comes from a source (all typed by hand)', () => {
    expect(priceFreshness([rate(5, true)])).toEqual({ age: null, show: true });
    expect(priceFreshness([])).toEqual({ age: null, show: true });
  });
});
