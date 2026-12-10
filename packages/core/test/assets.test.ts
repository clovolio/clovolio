import { describe, expect, it } from 'vitest';
import {
  ASSET_KINDS,
  type AssetSpec,
  DEFAULT_ASSET_RATES,
  assetCheckDue,
  assetValueAt,
  growthFactors,
  isAssetKind,
} from '../src/assets.ts';

const house: AssetSpec = {
  acquiredMonth: '2025-04',
  ratePct: '5',
  soldMonth: null,
  values: [{ month: '2025-04', value: '1350000000' }],
};
const car: AssetSpec = {
  acquiredMonth: '2025-12',
  ratePct: '-15',
  soldMonth: null,
  values: [{ month: '2025-12', value: '259000000' }],
};

describe('asset kinds', () => {
  it('lists kinds with a default yearly rate for each', () => {
    expect(ASSET_KINDS).toEqual(['property', 'vehicle', 'business', 'other']);
    expect(DEFAULT_ASSET_RATES).toEqual({
      property: '5',
      vehicle: '-15',
      business: '0',
      other: '0',
    });
    expect(isAssetKind('vehicle')).toBe(true);
    expect(isAssetKind('boat')).toBe(false);
  });
});

describe('growth factor memo', () => {
  it('computes the power once per (rate, months) pair and returns the same values', () => {
    const memo = growthFactors();
    const months = ['2025-04', '2026-04', '2027-04', '2027-10'];
    const plain = months.map((m) => assetValueAt(house, m, 0));
    const fast = months.map((m) => assetValueAt(house, m, 0, memo));
    expect(fast).toEqual(plain);
    expect(memo.size).toBe(4);
    // A second asset with the same rate and age reuses the entries.
    const twin = { ...house, values: [{ month: '2025-04', value: '1' }] };
    expect(assetValueAt(twin, '2026-04', 0, memo)).toBe(assetValueAt(twin, '2026-04', 0));
    expect(memo.size).toBe(4);
  });
});

describe('assetValueAt', () => {
  it('has no value before it was bought', () => {
    expect(assetValueAt(house, '2025-03')).toBeNull();
  });
  it('starts at the purchase value', () => {
    expect(assetValueAt(house, '2025-04')).toBe('1350000000');
  });
  it('grows or shrinks at the yearly rate, month by month', () => {
    expect(assetValueAt(house, '2026-04')).toBe('1417500000');
    expect(assetValueAt(car, '2026-12')).toBe('220150000');
    // Half a year at -15 %/yr: 259M x 0.85^0.5
    expect(assetValueAt(car, '2026-06')).toBe('238786201');
  });
  it('restarts from the latest typed or checked value', () => {
    const checked = { ...car, values: [...car.values, { month: '2026-06', value: '230000000' }] };
    expect(assetValueAt(checked, '2026-06')).toBe('230000000');
    expect(assetValueAt(checked, '2026-12')).toBe(
      assetValueAt(
        { ...car, acquiredMonth: '2026-06', values: [{ month: '2026-06', value: '230000000' }] },
        '2026-12',
      ),
    );
    // Months before the check still follow the purchase value.
    expect(assetValueAt(checked, '2026-03')).toBe(assetValueAt(car, '2026-03'));
  });
  it('has no value without a recorded value', () => {
    expect(assetValueAt({ ...house, values: [] }, '2026-01')).toBeNull();
  });
  it('keeps its value with a zero rate', () => {
    expect(assetValueAt({ ...house, ratePct: '0' }, '2030-01')).toBe('1350000000');
  });
  it('has no value from the month it was sold', () => {
    const sold = { ...car, soldMonth: '2026-08' };
    expect(assetValueAt(sold, '2026-07')).not.toBeNull();
    expect(assetValueAt(sold, '2026-08')).toBeNull();
  });
  it('rounds to whole units', () => {
    expect(
      assetValueAt({ ...car, values: [{ month: '2025-12', value: '1000.5' }] }, '2025-12'),
    ).toBe('1001');
  });
});

describe('assetCheckDue', () => {
  it('is due once the latest value is a year old, and not after a sale', () => {
    expect(assetCheckDue(house, '2026-03')).toBe(false);
    expect(assetCheckDue(house, '2026-04')).toBe(true);
    const checked = {
      ...house,
      values: [...house.values, { month: '2026-04', value: '1400000000' }],
    };
    expect(assetCheckDue(checked, '2026-12')).toBe(false);
    expect(assetCheckDue({ ...house, soldMonth: '2026-01' }, '2026-12')).toBe(false);
  });
});
