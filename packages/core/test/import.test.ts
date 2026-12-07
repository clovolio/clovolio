import { describe, expect, it } from 'vitest';
import { importTemplate, parseDelimited, parseMonthCell, parseSheet } from '../src/import.ts';

describe('parseDelimited', () => {
  it('reads CSV with quotes, TSV from Google Sheets, and semicolons', () => {
    expect(parseDelimited('a,b\n"x, y","say ""hi"""\n')).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
    ]);
    expect(parseDelimited('a\tb\r\n1\t2')).toEqual([
      ['a', 'b'],
      ['1', '2'],
    ]);
    expect(parseDelimited('a;b\n1,5;2')).toEqual([
      ['a', 'b'],
      ['1,5', '2'],
    ]);
    expect(parseDelimited('\n\na,b\n\n')).toEqual([['a', 'b']]);
  });
});

describe('parseMonthCell', () => {
  it('reads common month formats in English and Indonesian', () => {
    for (const [cell, m] of [
      ['2026-11', '2026-11'],
      ['2026-11-30', '2026-11'],
      ['Nov 2026', '2026-11'],
      ['November 2026', '2026-11'],
      ['Des 2026', '2026-12'],
      ['Agustus 2025', '2025-08'],
      ['Nov-26', '2026-11'],
      ['11/2026', '2026-11'],
      ['30/11/2026', '2026-11'],
    ] as const) {
      expect(parseMonthCell(cell), cell).toBe(m);
    }
    expect(parseMonthCell('Total')).toBeNull();
    expect(parseMonthCell('2026-13')).toBeNull();
  });
});

describe('parseSheet: long layout', () => {
  const rows = [
    ['Month', 'Platform', 'Holding', 'Amount', 'Unit', 'Class', 'Note'],
    ['Oct 2026', 'BCA', 'Tahapan', '20.000.000', 'Rp', '', 'Paid roof'],
    ['Oct 2026', 'Binance', 'BTC', '0,01', 'btc', '', ''],
    ['Nov 2026', 'BCA', 'Tahapan', '26.000.000', 'IDR', 'Kas & pasar uang', ''],
    ['Nov 2026', 'BCA', 'Tahapan', '1', 'IDR', '', ''],
    ['Nov 2026', 'Pluang', 'Gold', '5', 'gram', '', ''],
    ['Total', '', '', '999', '', '', ''],
    ['Nov 2026', 'Jago', 'Pocket', 'abc', 'IDR', '', ''],
    ['Nov 2026', 'Jago', 'Pocket', '1', 'DOGE', '', ''],
  ];
  const mapping = {
    layout: 'long' as const,
    headerRow: 0,
    locale: 'id' as const,
    columns: { month: 0, platform: 1, holding: 2, amount: 3, unit: 4, assetClass: 5, note: 6 },
    defaults: { unit: 'IDR' },
  };

  it('builds months, platforms and holdings, and lists rows it could not read', () => {
    const r = parseSheet(rows, mapping);
    expect(r.months).toEqual([
      {
        month: '2026-10',
        note: 'Paid roof',
        values: [
          { platform: 'BCA', holding: 'Tahapan', amount: '20000000' },
          { platform: 'Binance', holding: 'BTC', amount: '0.01' },
        ],
      },
      {
        month: '2026-11',
        note: null,
        values: [
          { platform: 'BCA', holding: 'Tahapan', amount: '26000000' },
          { platform: 'Pluang', holding: 'Gold', amount: '5' },
        ],
      },
    ]);
    expect(r.platforms).toEqual([
      { name: 'BCA', holdings: [{ name: 'Tahapan', unit: 'IDR', assetClass: 'cash' }] },
      { name: 'Binance', holdings: [{ name: 'BTC', unit: 'BTC', assetClass: 'crypto' }] },
      { name: 'Pluang', holdings: [{ name: 'Gold', unit: 'GOLDG', assetClass: 'gold' }] },
    ]);
    expect(r.errors).toEqual([
      { row: 5, reason: 'duplicate', value: 'Nov 2026 · BCA · Tahapan' },
      { row: 7, reason: 'bad_month', value: 'Total' },
      { row: 8, reason: 'bad_amount', value: 'abc' },
      { row: 9, reason: 'bad_unit', value: 'DOGE' },
    ]);
    expect(r.rowsRead).toBe(4);
  });

  it('uses a default platform and skips blank amounts', () => {
    const r = parseSheet(
      [
        ['When', 'What', 'How much'],
        ['2026-11', 'Cash', ''],
        ['2026-11', 'Savings', '1,500,000'],
      ],
      {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { month: 0, holding: 1, amount: 2 },
        defaults: { unit: 'IDR', platform: 'Imported' },
      },
    );
    expect(r.months[0]!.values).toEqual([
      { platform: 'Imported', holding: 'Savings', amount: '1500000' },
    ]);
    expect(r.errors).toEqual([]);
  });
});

describe('parseSheet: wide layout', () => {
  it('reads months from header cells (like a "Wealth Monitor" sheet)', () => {
    const rows = [
      ['Wealth Monitor 2026'],
      ['Platform', 'Holding', 'Unit', 'Sep 2026', 'Oct 2026', 'Notes', 'Nov 2026'],
      ['BCA', 'Tahapan', 'IDR', '25,000,000', '20,000,000', 'x', '26,000,000'],
      ['Binance', 'USDT', 'USDT', '1,000', '', 'y', '1,150'],
      ['', '', '', '', '', '', ''],
    ];
    const r = parseSheet(rows, {
      layout: 'wide',
      headerRow: 1,
      locale: 'en',
      columns: { platform: 0, holding: 1, unit: 2 },
      defaults: {},
    });
    expect(r.months.map((m) => [m.month, m.values.length])).toEqual([
      ['2026-09', 2],
      ['2026-10', 1],
      ['2026-11', 2],
    ]);
    expect(r.platforms[1]).toEqual({
      name: 'Binance',
      holdings: [{ name: 'USDT', unit: 'USDT', assetClass: 'stable' }],
    });
    expect(r.errors).toEqual([]);
  });
  it('needs at least one month column and a holding column', () => {
    expect(
      parseSheet(
        [
          ['A', 'B'],
          ['x', '1'],
        ],
        { layout: 'wide', headerRow: 0, locale: 'en', columns: { holding: 0 }, defaults: {} },
      ).errors,
    ).toEqual([{ row: 1, reason: 'no_month_columns', value: '' }]);
    expect(() =>
      parseSheet([['a']], {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { month: 0, amount: 0 } as never,
        defaults: {},
      }),
    ).toThrow(/holding/);
  });
});

describe('parseSheet: more rows', () => {
  it('reports missing holdings and negative amounts, reads class names, falls back for unknown classes', () => {
    const r = parseSheet(
      [
        ['m', 'p', 'h', 'a', 'c'],
        ['2026-11', 'Broker', '', '5', ''],
        ['2026-11', 'Broker', 'Fund', '-5', ''],
        ['2026-11', 'Broker', 'Index', '5', 'Stocks'],
        ['2026-11', 'broker', 'Bond', '5', 'whatever'],
        ['2026-11', 'Broker', 'SBR', '5', 'obligasi'],
      ],
      {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { month: 0, platform: 1, holding: 2, amount: 3, assetClass: 4 },
        defaults: { unit: 'IDR' },
      },
    );
    expect(r.errors.map((e) => e.reason)).toEqual(['missing_holding', 'bad_amount']);
    expect(r.platforms).toEqual([
      {
        name: 'Broker',
        holdings: [
          { name: 'Index', unit: 'IDR', assetClass: 'stocks' },
          { name: 'Bond', unit: 'IDR', assetClass: 'cash' },
          { name: 'SBR', unit: 'IDR', assetClass: 'bonds' },
        ],
      },
    ]);
    expect(r.months[0]!.values.map((v) => v.platform)).toEqual(['Broker', 'Broker', 'Broker']);
  });
  it('needs a unit when there is no unit column or default', () => {
    const r = parseSheet(
      [
        ['m', 'h', 'a'],
        ['2026-11', 'X', '1'],
      ],
      {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { month: 0, holding: 1, amount: 2 },
        defaults: {},
      },
    );
    expect(r.errors).toEqual([{ row: 2, reason: 'bad_unit', value: '' }]);
  });
  it('rejects unknown month names', () => {
    expect(parseMonthCell('Foo 2026')).toBeNull();
  });
});

describe('parseSheet: edges', () => {
  it('handles empty input, short rows, blank rows, months out of order and wide duplicates', () => {
    expect(parseDelimited('')).toEqual([]);
    expect(() =>
      parseSheet([], {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { holding: 0, amount: 1 },
        defaults: {},
      }),
    ).toThrow(/month and amount/);
    expect(
      parseSheet([], {
        layout: 'wide',
        headerRow: 3,
        locale: 'en',
        columns: { holding: 0 },
        defaults: {},
      }).errors[0]!.reason,
    ).toBe('no_month_columns');
    const long = parseSheet(
      [
        ['m', 'h', 'a'],
        ['2026-12', 'X', '1'],
        ['', '', ''],
        ['2026-10', 'X', '2'],
      ],
      {
        layout: 'long',
        headerRow: 0,
        locale: 'en',
        columns: { month: 0, holding: 1, amount: 2 },
        defaults: { unit: 'IDR' },
      },
    );
    expect(long.months.map((m) => m.month)).toEqual(['2026-10', '2026-12']);
    const wide = parseSheet(
      [
        ['h', 'Nov 2026', 'Dec 2026'],
        ['X', '1'],
        ['x', '2', '3'],
      ],
      {
        layout: 'wide',
        headerRow: 0,
        locale: 'en',
        columns: { holding: 0 },
        defaults: { unit: 'IDR' },
      },
    );
    expect(wide.errors).toEqual([{ row: 3, reason: 'duplicate', value: '2026-11 · x · x' }]);
    expect(wide.months[1]!.values).toEqual([{ platform: 'X', holding: 'X', amount: '3' }]);
  });
});

describe('parseSheet: typed cells from .xlsx', () => {
  it('takes number cells as exact amounts whatever the locale', () => {
    const r = parseSheet(
      [
        ['m', 'h', 'a'],
        ['2026-11-30', 'Gold', 1234.567],
        ['2026-11-30', 'Cash', 1e-7],
        ['2026-11-30', 'Blank', null],
      ],
      {
        layout: 'long',
        headerRow: 0,
        locale: 'id',
        columns: { month: 0, holding: 1, amount: 2 },
        defaults: { unit: 'GOLDG' },
      },
    );
    expect(r.months[0]!.values.map((v) => v.amount)).toEqual(['1234.567', '0.0000001']);
    expect(r.errors).toEqual([]);
  });
});

describe('importTemplate', () => {
  const months = ['2026-10', '2026-11'] as const;
  it('long layout: one row per holding per month, read back without errors', () => {
    const csv = importTemplate('long', [...months]);
    const rows = parseDelimited(csv);
    expect(rows[0]).toEqual(['Month', 'Platform', 'Holding', 'Amount', 'Unit', 'Class']);
    const r = parseSheet(rows, {
      layout: 'long',
      headerRow: 0,
      locale: 'en',
      columns: { month: 0, platform: 1, holding: 2, amount: 3, unit: 4, assetClass: 5 },
      defaults: {},
    });
    expect(r.errors).toEqual([]);
    expect(r.months.map((m) => m.month)).toEqual(['2026-10', '2026-11']);
    expect(r.platforms.map((p) => p.name)).toEqual(['Example Bank', 'Example Exchange']);
  });
  it('wide layout: months as columns, read back without errors', () => {
    const csv = importTemplate('wide', [...months]);
    const rows = parseDelimited(csv);
    expect(rows[0]).toEqual(['Platform', 'Holding', 'Unit', 'Class', '2026-10', '2026-11']);
    const r = parseSheet(rows, {
      layout: 'wide',
      headerRow: 0,
      locale: 'en',
      columns: { platform: 0, holding: 1, unit: 2, assetClass: 3 },
      defaults: {},
    });
    expect(r.errors).toEqual([]);
    expect(r.months.map((m) => [m.month, m.values.length])).toEqual([
      ['2026-10', 3],
      ['2026-11', 3],
    ]);
  });
});
