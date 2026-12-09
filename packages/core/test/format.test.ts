import { describe, expect, it } from 'vitest';
import {
  formatAmountInput,
  formatDate,
  formatMoney,
  formatMonth,
  formatPercent,
} from '../src/format.ts';

describe('formatMoney IDR', () => {
  it('compacts to M/B in en and jt/M in id', () => {
    expect(formatMoney('161000000', 'IDR', 'en', { compact: true })).toBe('Rp 161M');
    expect(formatMoney('161400000', 'IDR', 'id', { compact: true })).toBe('Rp 161 jt');
    expect(formatMoney('7500000', 'IDR', 'en', { compact: true })).toBe('Rp 7.5M');
    expect(formatMoney('7500000', 'IDR', 'id', { compact: true })).toBe('Rp 7,5 jt');
    expect(formatMoney('1500000000', 'IDR', 'en', { compact: true })).toBe('Rp 1.5B');
    expect(formatMoney('1500000000', 'IDR', 'id', { compact: true })).toBe('Rp 1,5 M');
    expect(formatMoney('1234000000', 'IDR', 'id', { compact: true })).toBe('Rp 1,23 M');
    expect(formatMoney('950000', 'IDR', 'id', { compact: true })).toBe('Rp 950.000');
    expect(formatMoney('1234000000', 'IDR', 'en', { compact: true })).toBe('Rp 1.23B');
    expect(formatMoney('950000', 'IDR', 'en', { compact: true })).toBe('Rp 950,000');
    expect(formatMoney('-9000000', 'IDR', 'en', { compact: true })).toBe('−Rp 9M');
  });
  it('writes full amounts with locale grouping', () => {
    expect(formatMoney('1500000', 'IDR', 'en')).toBe('Rp 1,500,000');
    expect(formatMoney('1500000', 'IDR', 'id')).toBe('Rp 1.500.000');
    expect(formatMoney('1500000.6', 'IDR', 'id')).toBe('Rp 1.500.001');
  });
});

describe('formatMoney other units', () => {
  it('formats fiat with symbols', () => {
    expect(formatMoney('1234.5', 'USD', 'en')).toBe('$1,234.50');
    expect(formatMoney('1234.5', 'USD', 'id')).toBe('$1.234,50');
    expect(formatMoney('9876.4', 'USD', 'en', { compact: true })).toBe('$9,876');
    expect(formatMoney('98.4', 'SGD', 'en', { compact: true })).toBe('S$98.40');
    // Whole amounts drop the cents in the short form ($300), others keep them.
    expect(formatMoney('300', 'USD', 'en', { compact: true })).toBe('$300');
    expect(formatMoney('300.00', 'USD', 'en')).toBe('$300.00');
    expect(formatMoney('-5', 'EUR', 'en')).toBe('−€5.00');
  });
  it('formats stablecoins, coins and gold', () => {
    expect(formatMoney('1150.4', 'USDT', 'en', { compact: true })).toBe('1,150 USDT');
    expect(formatMoney('1150.4', 'USDT', 'en')).toBe('1,150.40 USDT');
    expect(formatMoney('0.05', 'BTC', 'en')).toBe('0.05 BTC');
    expect(formatMoney('0.12345678', 'BTC', 'id')).toBe('0,12345678 BTC');
    expect(formatMoney('12.5', 'GOLDG', 'en')).toBe('12.5 g gold');
    expect(formatMoney('12.5', 'GOLDG', 'id')).toBe('12,5 g emas');
    expect(formatMoney('1.25', 'XAU', 'en')).toBe('1.25 oz gold');
    expect(formatMoney('1.25', 'XAU', 'id')).toBe('1,25 oz emas');
    expect(formatMoney('0.5', 'XAUT', 'en')).toBe('0.5 XAUT');
  });
});

describe('formatAmountInput', () => {
  it('groups for editing with full precision', () => {
    expect(formatAmountInput('21000000', 'IDR', 'en')).toBe('21,000,000');
    expect(formatAmountInput('21000000', 'IDR', 'id')).toBe('21.000.000');
    expect(formatAmountInput('0.016', 'BTC', 'en')).toBe('0.016');
    expect(formatAmountInput('1150.5', 'USDT', 'id')).toBe('1.150,5');
    expect(formatAmountInput('0', 'USD', 'en')).toBe('0');
  });
});

describe('formatPercent', () => {
  it('formats plain and signed', () => {
    expect(formatPercent('78', 'en')).toBe('78%');
    expect(formatPercent('2.3', 'id', { signed: true })).toBe('+2,3%');
    expect(formatPercent('-25', 'en', { signed: true })).toBe('−25%');
    expect(formatPercent('0', 'en', { signed: true })).toBe('0%');
  });
});

describe('dates', () => {
  it('formats months', () => {
    expect(formatMonth('2026-12', 'en')).toBe('Dec 2026');
    expect(formatMonth('2026-12', 'id')).toBe('Des 2026');
    expect(formatMonth('2026-05', 'id', { long: true })).toBe('Mei 2026');
    expect(formatMonth('2026-12', 'en', { long: true })).toBe('December 2026');
    expect(formatMonth('2026-12', 'id', { long: true, monthOnly: true })).toBe('Desember');
  });
  it('formats dates', () => {
    expect(formatDate('2026-12-05', 'en')).toBe('5 Dec 2026');
    expect(formatDate('2026-12-05', 'id')).toBe('5 Des 2026');
    expect(formatDate('2026-12-05', 'en', { long: true })).toBe('Saturday, 5 December 2026');
    expect(formatDate('2026-12-05', 'id', { long: true })).toBe('Sabtu, 5 Desember 2026');
  });
});

describe('format edge cases', () => {
  it('handles negatives in inputs and compact zeros', () => {
    expect(formatAmountInput('-1500', 'USD', 'en')).toBe('-1,500');
    expect(formatMoney('0', 'IDR', 'en', { compact: true })).toBe('Rp 0');
    expect(formatMoney('250000000', 'IDR', 'en', { compact: true })).toBe('Rp 250M');
    expect(formatMoney('15.25', 'SAR', 'en')).toBe('SAR 15.25');
    expect(formatMoney('-0.5', 'ETH', 'en')).toBe('−0.5 ETH');
  });
});
