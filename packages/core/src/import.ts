/**
 * Spreadsheet import: parse pasted/CSV text, read month cells, and turn a sheet
 * plus a column mapping into proposed months, platforms and holdings, with row errors.
 * Long layout: one row per holding per month. Wide layout: months as columns.
 */
import { type DecimalString, type Locale, dec, parseAmount, toDecimalString } from './money.ts';
import { type Month, isMonth } from './months.ts';
import { type AssetClass, isUnitCode, suggestClass } from './units.ts';

/** Parse CSV / TSV / semicolon-separated text (quotes supported); blank lines are dropped. */
export function parseDelimited(text: string): string[][] {
  const t = text.replace(/\r\n?/g, '\n');
  const firstLine = t.split('\n').find((l) => l.trim() !== '') ?? '';
  const delim = firstLine.includes('\t')
    ? '\t'
    : firstLine.split(';').length > firstLine.split(',').length
      ? ';'
      : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < t.length; i++) {
    const ch = t[i]!;
    if (quoted) {
      if (ch === '"') {
        if (t[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n') {
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const MONTH_NAMES: Record<string, number> = {};
[
  ['jan', 'january', 'januari'],
  ['feb', 'february', 'februari', 'peb'],
  ['mar', 'march', 'maret'],
  ['apr', 'april'],
  ['may', 'mei'],
  ['jun', 'june', 'juni'],
  ['jul', 'july', 'juli'],
  ['aug', 'august', 'agu', 'agt', 'agustus'],
  ['sep', 'sept', 'september'],
  ['oct', 'october', 'okt', 'oktober'],
  ['nov', 'november', 'nop', 'nopember'],
  ['dec', 'december', 'des', 'desember'],
].forEach((names, i) => names.forEach((n) => (MONTH_NAMES[n] = i + 1)));

const pad = (n: number) => String(n).padStart(2, '0');
function mk(y: number, mo: number): Month | null {
  const m = `${y}-${pad(mo)}`;
  return isMonth(m) ? m : null;
}

/** Read a month from a cell: 2026-11, 2026-11-30, Nov 2026, Desember 2026, Nov-26, 11/2026, 30/11/2026. */
export function parseMonthCell(cell: string): Month | null {
  const s = cell.trim().toLowerCase();
  let r: RegExpExecArray | null;
  if ((r = /^(\d{4})-(\d{1,2})(-\d{1,2})?(t.*)?$/.exec(s))) return mk(Number(r[1]), Number(r[2])); // not money
  if ((r = /^([a-z]+)\.?[\s\-/']+(\d{2}|\d{4})$/.exec(s))) {
    const mo = MONTH_NAMES[r[1]!];
    if (!mo) return null;
    const y = r[2]!.length === 2 ? 2000 + Number(r[2]) : Number(r[2]); // not money
    return mk(y, mo);
  }
  if ((r = /^(\d{1,2})\/(\d{4})$/.exec(s))) return mk(Number(r[2]), Number(r[1])); // not money
  if ((r = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/.exec(s))) return mk(Number(r[3]), Number(r[2])); // not money
  return null;
}

const UNIT_ALIASES: Record<string, string> = {
  rp: 'IDR',
  idr: 'IDR',
  $: 'USD',
  us$: 'USD',
  usd: 'USD',
  g: 'GOLDG',
  gr: 'GOLDG',
  gram: 'GOLDG',
  grams: 'GOLDG',
  'gram emas': 'GOLDG',
};

function parseUnit(cell: string): string | null {
  const s = cell.trim();
  const alias = UNIT_ALIASES[s.toLowerCase()];
  if (alias) return alias;
  const up = s.toUpperCase();
  return isUnitCode(up) ? up : null;
}

const CLASS_WORDS: Record<string, AssetClass> = {
  cash: 'cash',
  kas: 'cash',
  'cash & money market': 'cash',
  'kas & pasar uang': 'cash',
  rdpu: 'cash',
  tabungan: 'cash',
  savings: 'cash',
  bonds: 'bonds',
  bond: 'bonds',
  obligasi: 'bonds',
  'bonds & fixed income': 'bonds',
  'obligasi & pendapatan tetap': 'bonds',
  sbn: 'bonds',
  stocks: 'stocks',
  stock: 'stocks',
  saham: 'stocks',
  'mutual fund': 'stocks',
  reksadana: 'stocks',
  gold: 'gold',
  emas: 'gold',
  stable: 'stable',
  stablecoin: 'stable',
  crypto: 'crypto',
  kripto: 'crypto',
  receivables: 'receivables',
  receivable: 'receivables',
  piutang: 'receivables',
};

function parseClass(cell: string): AssetClass | null {
  const s = cell.trim().toLowerCase();
  if (!s) return null;
  return CLASS_WORDS[s] ?? null;
}

/** A sheet cell: text, or a number from an .xlsx file (taken as an exact value). */
export type Cell = string | number | null;

export interface ImportMapping {
  layout: 'long' | 'wide';
  /** 0-based index of the header row; data starts on the next row. */
  headerRow: number;
  /** Number format of the sheet. */
  locale: Locale;
  columns: {
    month?: number;
    platform?: number;
    holding?: number;
    amount?: number;
    unit?: number;
    assetClass?: number;
    note?: number;
  };
  defaults: { unit?: string; platform?: string };
}

export type ImportErrorReason =
  'bad_month' | 'bad_amount' | 'bad_unit' | 'missing_holding' | 'duplicate' | 'no_month_columns';

export interface ImportError {
  /** 1-based sheet row. */
  row: number;
  reason: ImportErrorReason;
  value: string;
}

export interface ImportResult {
  months: {
    month: Month;
    note: string | null;
    values: { platform: string; holding: string; amount: DecimalString }[];
  }[];
  platforms: { name: string; holdings: { name: string; unit: string; assetClass: AssetClass }[] }[];
  errors: ImportError[];
  /** Values that were read. */
  rowsRead: number;
}

export function parseSheet(
  rows: readonly (readonly Cell[])[],
  mapping: ImportMapping,
): ImportResult {
  const c = mapping.columns;
  if (c.holding === undefined) throw new RangeError('The mapping needs a holding column');
  if (mapping.layout === 'long' && (c.month === undefined || c.amount === undefined))
    throw new RangeError('A long layout needs month and amount columns');

  const errors: ImportError[] = [];
  const platforms = new Map<
    string,
    Map<string, { name: string; unit: string; assetClass: AssetClass }>
  >();
  const months = new Map<
    Month,
    {
      note: string | null;
      values: Map<string, { platform: string; holding: string; amount: DecimalString }>;
    }
  >();
  // First spelling seen wins for each platform name (matching is case-insensitive).
  const platformNames = new Map<string, string>();
  let rowsRead = 0;
  const text = (v: Cell | undefined) => (v === null || v === undefined ? '' : String(v).trim());
  const get = (r: readonly Cell[], i: number | undefined) => (i === undefined ? '' : text(r[i]));

  function add(rowNo: number, month: Month, r: readonly Cell[], amountCell: Cell, note: string) {
    const holding = get(r, c.holding);
    if (!holding) {
      errors.push({ row: rowNo, reason: 'missing_holding', value: '' });
      return;
    }
    const platform = get(r, c.platform) || mapping.defaults.platform || holding;
    const unitCell = get(r, c.unit);
    const unit = unitCell ? parseUnit(unitCell) : (mapping.defaults.unit ?? null);
    if (!unit) {
      errors.push({ row: rowNo, reason: 'bad_unit', value: unitCell });
      return;
    }
    // Number cells from .xlsx are exact values; text goes through the sheet's number format.
    const amount =
      typeof amountCell === 'number'
        ? toDecimalString(dec(String(amountCell)))
        : parseAmount(text(amountCell).replace(/^(rp|\$)\s*/i, ''), mapping.locale);
    if (amount === null || amount.startsWith('-')) {
      errors.push({ row: rowNo, reason: 'bad_amount', value: text(amountCell) });
      return;
    }
    const m = months.get(month) ?? { note: null, values: new Map() };
    months.set(month, m);
    const key = `${platform.toLowerCase()}|${holding.toLowerCase()}`;
    if (m.values.has(key)) {
      errors.push({
        row: rowNo,
        reason: 'duplicate',
        value: `${get(r, c.month) || month} · ${platform} · ${holding}`,
      });
      return;
    }
    const p = platforms.get(platform.toLowerCase()) ?? new Map();
    platforms.set(platform.toLowerCase(), p);
    if (!p.has(holding.toLowerCase())) {
      p.set(holding.toLowerCase(), {
        name: holding,
        unit,
        assetClass: parseClass(get(r, c.assetClass)) ?? suggestClass(unit),
      });
    }
    if (note && !m.note) m.note = note;
    if (!platformNames.has(platform.toLowerCase()))
      platformNames.set(platform.toLowerCase(), platform);
    m.values.set(key, {
      platform: platformNames.get(platform.toLowerCase())!,
      holding: p.get(holding.toLowerCase())!.name,
      amount,
    });
    rowsRead++;
  }

  const data = rows.slice(mapping.headerRow + 1);
  if (mapping.layout === 'long') {
    data.forEach((r, i) => {
      const rowNo = mapping.headerRow + 2 + i;
      if (!r.some((x) => text(x) !== '')) return;
      const amountCell = r[c.amount!] ?? null;
      if (text(amountCell) === '') return;
      const month = parseMonthCell(get(r, c.month));
      if (!month) {
        errors.push({ row: rowNo, reason: 'bad_month', value: get(r, c.month) });
        return;
      }
      add(rowNo, month, r, amountCell, get(r, c.note));
    });
  } else {
    const header = rows[mapping.headerRow] ?? [];
    const used = new Set(Object.values(c).filter((x): x is number => x !== undefined));
    const monthCols = header
      .map((h, i) => ({ i, month: used.has(i) ? null : parseMonthCell(text(h)) }))
      .filter((x): x is { i: number; month: Month } => !!x.month);
    if (!monthCols.length)
      errors.push({ row: mapping.headerRow + 1, reason: 'no_month_columns', value: '' });
    data.forEach((r, i) => {
      const rowNo = mapping.headerRow + 2 + i;
      if (!r.some((x) => text(x) !== '')) return;
      for (const mc of monthCols) {
        const cell = r[mc.i] ?? null;
        if (text(cell) !== '') add(rowNo, mc.month, r, cell, '');
      }
    });
  }

  return {
    months: [...months.entries()]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([month, m]) => ({ month, note: m.note, values: [...m.values.values()] })),
    platforms: [...platforms.entries()].map(([k, hs]) => ({
      name: platformNames.get(k)!,
      holdings: [...hs.values()],
    })),
    errors,
    rowsRead,
  };
}

const TEMPLATE_ROWS: {
  platform: string;
  holding: string;
  unit: string;
  cls: string;
  amounts: string[];
}[] = [
  {
    platform: 'Example Bank',
    holding: 'Savings',
    unit: 'IDR',
    cls: 'cash',
    amounts: ['31000000', '32500000'],
  },
  {
    platform: 'Example Exchange',
    holding: 'Bitcoin',
    unit: 'BTC',
    cls: 'crypto',
    amounts: ['0.01', '0.012'],
  },
  {
    platform: 'Example Exchange',
    holding: 'USDT',
    unit: 'USDT',
    cls: 'stablecoin',
    amounts: ['500', '650'],
  },
];

/**
 * A small example sheet (CSV) in the given layout that imports without errors: plain numbers with a
 * dot for decimals, months as YYYY-MM. Uses the given months in order (the example has amounts for two).
 */
export function importTemplate(layout: 'long' | 'wide', months: Month[]): string {
  const ms = months.slice(0, 2);
  const lines: string[][] =
    layout === 'long'
      ? [
          ['Month', 'Platform', 'Holding', 'Amount', 'Unit', 'Class'],
          ...ms.flatMap((m, i) =>
            TEMPLATE_ROWS.map((r) => [m, r.platform, r.holding, r.amounts[i]!, r.unit, r.cls]),
          ),
        ]
      : [
          ['Platform', 'Holding', 'Unit', 'Class', ...ms],
          ...TEMPLATE_ROWS.map((r) => [
            r.platform,
            r.holding,
            r.unit,
            r.cls,
            ...r.amounts.slice(0, ms.length),
          ]),
        ];
  return lines.map((l) => l.join(',')).join('\n') + '\n';
}
