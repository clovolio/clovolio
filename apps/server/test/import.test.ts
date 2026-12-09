import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import writeXlsxFile from 'write-excel-file/node';
import type { PriceProvider } from '../src/extensions.ts';
import { type Api, type TestApp, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
let api: Api;

// History provider: IDR 16,000 per USD in every month; no BTC history before 2026-06.
const history: PriceProvider = {
  id: 'fake-history',
  kind: 'fiat',
  supports: (u) => u === 'IDR' || u === 'BTC',
  fetch: async () => [],
  history: async (units, date) =>
    units.flatMap((u) =>
      u === 'IDR'
        ? [{ unit: 'IDR', usdPerUnit: '0.0000625', source: 'frankfurter' }]
        : u === 'BTC' && date >= '2026-06'
          ? [{ unit: 'BTC', usdPerUnit: '80000', source: 'coingecko' }]
          : [],
    ),
};

beforeEach(async () => {
  t = await makeApp({ builtInPriceProviders: [history] });
  ({ api } = await setupOwner(t.app));
});
afterEach(async () => t.close());

const LONG =
  'Month,Platform,Holding,Amount,Unit\nOct 2026,BCA,Tahapan,"20,000,000",IDR\nOct 2026,Binance,BTC,0.01,BTC\nNov 2026,BCA,Tahapan,"26,000,000",IDR\nNov 2026,Binance,BTC,0.02,BTC\nJan 2027,BCA,Tahapan,1,IDR\nTotal,,,99,\n';
const mapping = {
  layout: 'long',
  headerRow: 0,
  locale: 'en',
  columns: { month: 0, platform: 1, holding: 2, amount: 3, unit: 4 },
  defaults: {},
};

async function parsed(text = LONG) {
  const r = await api('POST', '/import/parse', { kind: 'text', text });
  expect(r.statusCode, r.body).toBe(200);
  return r.json().sheets[0].rows;
}

describe('import', () => {
  it('parses pasted text and .xlsx files', async () => {
    expect((await parsed()).length).toBe(7);
    const buf = await writeXlsxFile([
      [{ value: 'Month' }, { value: 'Holding' }, { value: 'Amount' }],
      [
        { value: new Date(Date.UTC(2026, 10, 30)), type: Date, format: 'yyyy-mm-dd' },
        { value: 'Cash' },
        { value: 1234.5 },
      ],
    ] as never).toBuffer();
    const x = await api('POST', '/import/parse', {
      kind: 'xlsx',
      data: Buffer.from(buf).toString('base64'),
    });
    expect(x.json().sheets[0]).toMatchObject({
      rows: [
        ['Month', 'Holding', 'Amount'],
        ['2026-11-30', 'Cash', 1234.5],
      ],
    });
    expect(
      (
        await api('POST', '/import/parse', {
          kind: 'xlsx',
          data: Buffer.from('not a zip').toString('base64'),
        })
      ).json().error.code,
    ).toBe('unreadable_file');
  });

  it('previews months, totals, new platforms and unreadable rows', async () => {
    const rows = await parsed();
    const p = (await api('POST', '/import/preview', { rows, mapping })).json();
    expect(
      p.months.map((m: { month: string; values: number; future: boolean; rateUnits: string[] }) => [
        m.month,
        m.values,
        m.future,
        m.rateUnits,
      ]),
    ).toEqual([
      ['2026-10', 2, false, ['BTC']],
      ['2026-11', 2, false, ['BTC']],
      ['2027-01', 1, true, []],
    ]);
    // Each month's own rates (in the base currency), from history; null where history has none.
    expect(p.months[0].rates).toEqual([
      { unit: 'USD', value: '16000' },
      { unit: 'BTC', value: '1280000000' },
    ]);
    expect(p.months[2].rates).toEqual([]);
    // No CoinGecko key in tests: the wizard explains why coin rates may be empty.
    expect(p.coinHistory).toBe(false);
    expect(p.platforms.map((x: { name: string; exists: boolean }) => [x.name, x.exists])).toEqual([
      ['BCA', false],
      ['Binance', false],
    ]);
    expect(p.errors).toEqual([{ row: 7, reason: 'bad_month', value: 'Total' }]);
    expect(
      (
        await api('POST', '/import/preview', {
          rows,
          mapping: { ...mapping, columns: { month: 0 } },
        })
      ).json().error.code,
    ).toBe('invalid_mapping');
  });

  it('commits imported months with that month’s rates, skipping future and existing months', async () => {
    const rows = await parsed();
    const r = (await api('POST', '/import/commit', { rows, mapping })).json();
    expect(r).toEqual({
      imported: ['2026-10', '2026-11'],
      skipped: [],
      platformsCreated: 2,
      holdingsCreated: 2,
    });
    const oct = (await api('GET', '/checkins/2026-10')).json();
    expect(oct).toMatchObject({
      status: 'saved',
      origin: 'imported',
      rates: { IDR: '0.0000625', BTC: '80000' },
      rateSources: { IDR: 'history', BTC: 'history' },
    });
    expect(oct.total).toBe('32800000');
    const plats = (await api('GET', '/platforms')).json().items;
    expect(plats.map((p: { name: string; source: string }) => [p.name, p.source])).toEqual([
      ['BCA', 'file'],
      ['Binance', 'file'],
    ]);
    // Run again: both months exist now and are skipped unless overwrite.
    expect((await api('POST', '/import/commit', { rows, mapping })).json()).toMatchObject({
      imported: [],
      skipped: ['2026-10', '2026-11'],
      platformsCreated: 0,
      holdingsCreated: 0,
    });
    const over = await api('POST', '/import/commit', { rows, mapping, overwrite: true });
    expect(over.json().imported).toEqual(['2026-10', '2026-11']);
    expect((await api('GET', '/checkins?limit=10')).json().items).toHaveLength(2);
  });

  it('needs rates where history has none, and takes typed rates per month', async () => {
    const rows = await parsed(
      'Month,Platform,Holding,Amount,Unit\nMar 2026,Binance,BTC,0.01,BTC\nApr 2026,Binance,BTC,0.01,BTC\n',
    );
    const preview = (await api('POST', '/import/preview', { rows, mapping })).json();
    expect(preview.months[0].rates).toEqual([
      { unit: 'USD', value: '16000' },
      { unit: 'BTC', value: null },
    ]);
    const fail = (await api('POST', '/import/commit', { rows, mapping })).json();
    expect(fail.error).toMatchObject({
      code: 'missing_rates',
      details: { months: { '2026-03': ['BTC'], '2026-04': ['BTC'] } },
    });
    const ok = (
      await api('POST', '/import/commit', {
        rows,
        mapping,
        rates: { '2026-03': { BTC: '1200000000' }, '2026-04': { BTC: '1280000000' } },
      })
    ).json();
    expect(ok.imported).toEqual(['2026-03', '2026-04']);
    const mar = (await api('GET', '/checkins/2026-03')).json();
    expect(mar.rateSources).toEqual({ IDR: 'history', BTC: 'manual' });
    expect(mar.rates.BTC).toBe('75000');
    expect((await api('GET', '/checkins/2026-04')).json().rates.BTC).toBe('80000');
  });

  it('keeps the base currency rate for months held only in the base currency', async () => {
    // Totals need no rate here, but showing them in another currency does, as for a check-in.
    const rows = await parsed(
      'Month,Platform,Holding,Amount,Unit\nOct 2026,BCA,Tahapan,"20,000,000",IDR\n',
    );
    expect((await api('POST', '/import/commit', { rows, mapping })).json().imported).toEqual([
      '2026-10',
    ]);
    const oct = (await api('GET', '/checkins/2026-10')).json();
    expect(oct.rates).toEqual({ IDR: '0.0000625' });
    expect(oct.rateSources).toEqual({ IDR: 'history' });
  });

  it('a rate typed for a month wins over that month’s history', async () => {
    const rows = await parsed();
    await api('POST', '/import/commit', {
      rows,
      mapping,
      rates: { '2026-10': { USD: '15000', BTC: '1500000000' } },
    });
    const oct = (await api('GET', '/checkins/2026-10')).json();
    expect(oct.rateSources).toEqual({ IDR: 'manual', BTC: 'manual' });
    expect(oct.rates.BTC).toBe('100000');
    const nov = (await api('GET', '/checkins/2026-11')).json();
    expect(nov.rateSources).toEqual({ IDR: 'history', BTC: 'history' });
  });

  it('saves and deletes mappings', async () => {
    const id = (
      await api('POST', '/import/profiles', { name: 'Wealth Monitor 2026', mapping })
    ).json().id;
    expect((await api('GET', '/import/profiles')).json().items).toMatchObject([
      { id, name: 'Wealth Monitor 2026', layout: 'long', mapping },
    ]);
    expect((await api('DELETE', `/import/profiles/${id}`)).statusCode).toBe(200);
    expect((await api('DELETE', `/import/profiles/${id}`)).statusCode).toBe(404);
  });

  it('enforces size limits', async () => {
    const big = 'x'.repeat(10 * 1024 * 1024 + 1);
    expect(
      (await api('POST', '/import/parse', { kind: 'text', text: big })).json().error.code,
    ).toBe('file_too_large');
  });
});
