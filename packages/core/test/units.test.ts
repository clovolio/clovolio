import { describe, expect, it } from 'vitest';
import {
  ASSET_CLASSES,
  UNITS,
  fiatUnits,
  getUnit,
  isAssetClass,
  isUnitCode,
  suggestClass,
  unitDecimals,
} from '../src/units.ts';

describe('unit catalog', () => {
  it('has the documented units with kinds and decimals', () => {
    expect(getUnit('IDR')).toMatchObject({ kind: 'fiat', decimals: 0, symbol: 'Rp' });
    expect(getUnit('USD')).toMatchObject({ kind: 'fiat', decimals: 2 });
    expect(getUnit('USDT')).toMatchObject({ kind: 'stablecoin' });
    expect(getUnit('BTC')).toMatchObject({ kind: 'coin', decimals: 8 });
    expect(getUnit('GOLDG')).toMatchObject({ kind: 'metal' });
    expect(Object.keys(UNITS)).toEqual(
      expect.arrayContaining([
        'SGD',
        'EUR',
        'JPY',
        'MYR',
        'AUD',
        'SAR',
        'GBP',
        'CNY',
        'USDC',
        'ETH',
        'SOL',
        'PAXG',
      ]),
    );
  });
  it('validates codes and classes', () => {
    expect(isUnitCode('IDR')).toBe(true);
    expect(isUnitCode('XYZ')).toBe(false);
    expect(isAssetClass('cash')).toBe(true);
    expect(isAssetClass('house')).toBe(false);
    expect(ASSET_CLASSES).toEqual([
      'cash',
      'bonds',
      'stocks',
      'gold',
      'stable',
      'crypto',
      'receivables',
    ]);
  });
  it('lists fiat units', () => {
    expect(fiatUnits()).toContain('IDR');
    expect(fiatUnits()).not.toContain('BTC');
  });
  it('knows decimals, unknown unit throws', () => {
    expect(unitDecimals('JPY')).toBe(0);
    expect(() => getUnit('XYZ')).toThrow(/Unknown unit/);
  });
});

describe('suggestClass', () => {
  it('follows the classification defaults', () => {
    expect(suggestClass('BTC')).toBe('crypto');
    expect(suggestClass('ETH')).toBe('crypto');
    expect(suggestClass('USDT')).toBe('stable');
    expect(suggestClass('USDC')).toBe('stable');
    expect(suggestClass('PAXG')).toBe('gold');
    expect(suggestClass('GOLDG')).toBe('gold');
    expect(suggestClass('IDR')).toBe('cash');
    expect(suggestClass('USD', 'stocks')).toBe('stocks');
  });
});
