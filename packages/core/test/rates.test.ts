import { describe, expect, it } from 'vitest';
import {
  roundRate,
  MissingRateError,
  basePerUnit,
  convert,
  usdPerBaseFromUsd,
  usdPerUnitFromBase,
} from '../src/rates.ts';
import { roundTo } from '../src/money.ts';

const rates = {
  USD: '1',
  IDR: '0.0000606060606060606060606', // 1 USD = 16,500 IDR
  SGD: '0.7696969696969697',
  BTC: '90909.0909090909',
  USDT: '0.9987878787878788',
};

describe('convert', () => {
  it('converts through the USD pivot', () => {
    expect(roundTo(convert('16500', 'IDR', 'USD', rates), 2)).toBe('1');
    expect(roundTo(convert('1', 'USD', 'IDR', rates), 0)).toBe('16500');
    expect(roundTo(convert('0.01', 'BTC', 'IDR', rates), 0)).toBe('15000000');
  });
  it('same unit needs no rate', () => {
    expect(convert('123.45', 'EUR', 'EUR', {})).toBe('123.45');
    expect(convert('0', 'EUR', 'IDR', {})).toBe('0');
  });
  it('throws a typed error on a missing rate', () => {
    expect(() => convert('1', 'EUR', 'IDR', rates)).toThrow(MissingRateError);
    try {
      convert('1', 'EUR', 'IDR', rates);
    } catch (e) {
      expect((e as MissingRateError).unit).toBe('EUR');
    }
  });
  it('round-trips within unit precision', () => {
    for (const [a, b] of [
      ['IDR', 'SGD'],
      ['BTC', 'USDT'],
      ['USD', 'IDR'],
    ] as const) {
      const v = '1234.5678';
      expect(roundTo(convert(convert(v, a, b, rates), b, a, rates), 4)).toBe(v);
    }
  });
});

describe('base entry helpers', () => {
  it('turns "1 USD = 16,500 IDR" into usd_per_unit and back', () => {
    const usdPerIdr = usdPerBaseFromUsd('16500');
    expect(roundTo(usdPerIdr, 12)).toBe('0.000060606061');
    const usdPerSgd = usdPerUnitFromBase('12700', usdPerIdr);
    expect(roundTo(usdPerSgd, 6)).toBe('0.769697');
    expect(roundTo(basePerUnit(usdPerSgd, usdPerIdr), 0)).toBe('12700');
  });
});

describe('USD rate', () => {
  it('defaults USD to 1 and respects an explicit USD rate', () => {
    expect(convert('2', 'USD', 'BTC', { BTC: '100000' })).toBe('0.00002');
    expect(convert('2', 'USD', 'EUR', { USD: '1', EUR: '2' })).toBe('1');
    expect(() => convert('2', 'USD', 'EUR', { EUR: '0' })).toThrow(MissingRateError);
  });
});

describe('requiredRateUnits', () => {
  it('needs no rates when everything is in the base currency', async () => {
    const { requiredRateUnits } = await import('../src/rates.ts');
    expect(requiredRateUnits(['IDR', 'IDR'], 'IDR')).toEqual([]);
  });
  it('needs every other unit plus the base, never USD', async () => {
    const { requiredRateUnits } = await import('../src/rates.ts');
    expect(requiredRateUnits(['IDR', 'BTC', 'USDT', 'BTC'], 'IDR')).toEqual(['BTC', 'IDR', 'USDT']);
    expect(requiredRateUnits(['USD', 'IDR'], 'IDR')).toEqual(['IDR']);
    expect(requiredRateUnits(['USD', 'SGD'], 'USD')).toEqual(['SGD']);
  });
});

describe('pivot precision', () => {
  it('does not leave 0.999… artifacts from 1/x rates', () => {
    const r = { IDR: usdPerBaseFromUsd('16500') };
    expect(convert('500', 'USD', 'IDR', r)).toBe('8250000');
    expect(convert('8250000', 'IDR', 'USD', r)).toBe('500');
    expect(convert('0.12345678', 'BTC', 'IDR', { ...r, BTC: '90000' })).toBe('183333318.3');
  });
});

describe('gold and rate layers', () => {
  it('derives gold per gram from PAXG (1 troy oz)', async () => {
    const { goldGramFromPaxg } = await import('../src/rates.ts');
    expect(goldGramFromPaxg('3110.34768')).toBe('100');
  });
  it('prices a troy ounce of gold from PAXG, XAUT or gold grams when it has no rate', () => {
    expect(convert('2', 'XAU', 'USD', { PAXG: '4000' })).toBe('8000');
    expect(convert('2', 'XAU', 'USD', { XAUT: '3990' })).toBe('7980');
    expect(convert('1', 'XAU', 'USD', { GOLDG: '100' })).toBe('3110.34768');
    expect(convert('1', 'XAU', 'USD', { XAU: '4100', PAXG: '4000' })).toBe('4100');
    expect(() => convert('1', 'XAU', 'USD', { BTC: '90000' })).toThrow(MissingRateError);
  });
  it('merges rate layers, later layers win, empty values ignored', async () => {
    const { mergeRates } = await import('../src/rates.ts');
    expect(mergeRates({ A: '1', B: '2' }, { B: '3', C: '' }, undefined, { D: '4' })).toEqual({
      A: '1',
      B: '3',
      D: '4',
    });
  });
});

describe('basePerUnit precision', () => {
  it('drops pivot tails', () => {
    expect(basePerUnit('90000', usdPerBaseFromUsd('16500'))).toBe('1485000000');
  });
});

describe('roundRate', () => {
  it('keeps rates readable: whole numbers from 1,000, cents from 1, more places below 1', () => {
    expect(roundRate('861260040.65494692')).toBe('861260041');
    expect(roundRate('18384.47386112')).toBe('18384');
    expect(roundRate('16.5049')).toBe('16.5');
    expect(roundRate('1.005')).toBe('1.01');
    expect(roundRate('0.0000606060606')).toBe('0.00006061');
    expect(roundRate('0')).toBe('0');
  });
});
