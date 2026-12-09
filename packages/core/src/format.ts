/** Display formatting for en and id. Pure string work on decimals, no floats. */
import { type DecimalString, type Locale, dec, toDecimalString } from './money.ts';
import { type Month } from './months.ts';
import { getUnit } from './units.ts';
import { PERCENT_UNIT } from './mask.ts';

const MINUS = '−';

function marks(locale: Locale) {
  return locale === 'id' ? { group: '.', decimal: ',' } : { group: ',', decimal: '.' };
}

/** Insert grouping into a non-negative canonical decimal string. */
function group(abs: string, locale: Locale): string {
  const { group: g, decimal: d } = marks(locale);
  const [i, f] = abs.split('.') as [string, string | undefined];
  const int = i.replace(/\B(?=(\d{3})+(?!\d))/g, g);
  return f ? `${int}${d}${f}` : int;
}

/** Fixed decimals, half up, grouped. */
function fixed(abs: DecimalString, places: number, locale: Locale): string {
  return group(dec(abs).toFixed(places, 4), locale);
}

/** Up to `places` decimals, trailing zeros trimmed, grouped. */
function trimmed(abs: DecimalString, places: number, locale: Locale): string {
  return group(toDecimalString(dec(abs).toDecimalPlaces(places, 4)), locale);
}

/** Millions and billions: "jt" / "M" (miliar) in Indonesian, "M" / "B" in English. */
const IDR_SUFFIX: Record<Locale, { million: string; billion: string }> = {
  en: { million: 'M', billion: 'B' },
  id: { million: ' jt', billion: ' M' },
};

function idrCompact(abs: DecimalString, locale: Locale): string {
  const v = dec(abs);
  const sfx = IDR_SUFFIX[locale];
  if (v.gte(1e9))
    return `Rp ${trimmed(toDecimalString(v.dividedBy(1e9)), 2, locale)}${sfx.billion}`;
  if (v.gte(1e6)) {
    const mn = toDecimalString(v.dividedBy(1e6));
    return `Rp ${trimmed(mn, v.gte(1e8) ? 0 : 1, locale)}${sfx.million}`;
  }
  return `Rp ${fixed(abs, 0, locale)}`;
}

export interface MoneyFormatOptions {
  /** Short form for summaries ("Rp 161M", id "Rp 161 jt"); full form for tables and inputs. */
  compact?: boolean;
}

export function formatMoney(
  value: DecimalString,
  unit: string,
  locale: Locale,
  opts: MoneyFormatOptions = {},
): string {
  const d = dec(value);
  const sign = d.isNegative() && !d.isZero() ? MINUS : '';
  const abs = toDecimalString(d.abs());
  if (unit === PERCENT_UNIT) return `${sign}${trimmed(abs, 1, locale)}%`;
  const info = getUnit(unit);
  let body: string;
  if (unit === 'IDR') {
    body = opts.compact ? idrCompact(abs, locale) : `Rp ${fixed(abs, 0, locale)}`;
  } else if (info.kind === 'fiat') {
    // Short form: no cents from 1,000 up or for whole amounts ($300); otherwise keep them.
    const places = opts.compact && (dec(abs).gte(1000) || dec(abs).isInteger()) ? 0 : info.decimals;
    const sym = info.symbol!;
    body = `${sym}${/[A-Z]$/.test(sym) ? ' ' : ''}${fixed(abs, places, locale)}`;
  } else if (info.kind === 'stablecoin') {
    body = `${fixed(abs, opts.compact ? 0 : info.decimals, locale)} ${unit}`;
  } else if (unit === 'GOLDG') {
    body = `${trimmed(abs, 2, locale)} g ${locale === 'id' ? 'emas' : 'gold'}`;
  } else if (unit === 'XAU') {
    body = `${trimmed(abs, 4, locale)} oz ${locale === 'id' ? 'emas' : 'gold'}`;
  } else {
    body = `${trimmed(abs, info.decimals, locale)} ${unit}`;
  }
  return sign + body;
}

/** Value prefilled into an amount input: grouped, natural precision. */
export function formatAmountInput(value: DecimalString, unit: string, locale: Locale): string {
  const d = dec(value).toDecimalPlaces(getUnit(unit).decimals, 4);
  const sign = d.isNegative() && !d.isZero() ? '-' : '';
  return sign + group(toDecimalString(d.abs()), locale);
}

export function formatPercent(
  value: DecimalString,
  locale: Locale,
  opts: { signed?: boolean } = {},
): string {
  const d = dec(value);
  const body = trimmed(toDecimalString(d.abs()), 1, locale) + '%';
  if (d.isZero()) return body;
  if (d.isNegative()) return MINUS + body;
  return (opts.signed ? '+' : '') + body;
}

const MONTHS: Record<Locale, { short: string[]; long: string[]; days: string[] }> = {
  en: {
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
    long: [
      'January',
      'February',
      'March',
      'April',
      'May',
      'June',
      'July',
      'August',
      'September',
      'October',
      'November',
      'December',
    ],
    days: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  },
  id: {
    short: ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'],
    long: [
      'Januari',
      'Februari',
      'Maret',
      'April',
      'Mei',
      'Juni',
      'Juli',
      'Agustus',
      'September',
      'Oktober',
      'November',
      'Desember',
    ],
    days: ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'],
  },
};

/** "Dec 2026" / "Des 2026"; long: "December 2026"; monthOnly: "December". */
export function formatMonth(
  m: Month,
  locale: Locale,
  opts: { long?: boolean; monthOnly?: boolean } = {},
): string {
  const [y, mo] = m.split('-') as [string, string];
  const names = MONTHS[locale][opts.long ? 'long' : 'short'];
  const name = names[Number(mo) - 1]!; // not money
  return opts.monthOnly ? name : `${name} ${y}`;
}

/** "5 Dec 2026" / "5 Des 2026"; long: "Saturday, 5 December 2026". Input 'YYYY-MM-DD'. */
export function formatDate(isoDate: string, locale: Locale, opts: { long?: boolean } = {}): string {
  const [y, mo, d] = isoDate
    .slice(0, 10)
    .split('-')
    .map((x) => Number(x)) as [number, number, number]; // not money
  const t = MONTHS[locale];
  if (!opts.long) return `${d} ${t.short[mo - 1]} ${y}`;
  const weekday = new Date(Date.UTC(y, mo - 1, d)).getUTCDay();
  return `${t.days[weekday]}, ${d} ${t.long[mo - 1]} ${y}`;
}

/**
 * Live formatting for an amount input: keeps digits and one decimal mark of the locale, groups the
 * whole part ("1,500,000.5" in en, "1.500.000,5" in id) and keeps the caret after the same digit.
 * Pass the text and caret from before the edit so that deleting a separator deletes the digit next
 * to it instead of doing nothing.
 */
export function groupTyping(
  text: string,
  caret: number,
  locale: Locale,
  prev?: { text: string; caret: number },
): { text: string; caret: number } {
  const { group: g, decimal: d } = marks(locale);
  if (
    prev &&
    prev.text[caret] === g &&
    text === prev.text.slice(0, caret) + prev.text.slice(caret + 1)
  ) {
    // Only a separator went away: remove the digit it guarded (before it on Backspace).
    const at = prev.caret === caret + 1 ? caret - 1 : caret;
    if (at >= 0) {
      text = text.slice(0, at) + text.slice(at + 1);
      caret = at;
    }
  }
  let clean = '';
  let before = 0;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
    const keep = (ch >= '0' && ch <= '9') || (ch === d && !clean.includes(d));
    if (!keep) continue;
    clean += ch;
    if (i < caret) before++;
  }
  const cut = clean.indexOf(d);
  const intRaw = cut === -1 ? clean : clean.slice(0, cut);
  const rest = cut === -1 ? '' : clean.slice(cut);
  const int = intRaw.replace(/^0+(?=\d)/, '');
  before -= Math.min(intRaw.length - int.length, before);
  const out = int.replace(/\B(?=(\d{3})+(?!\d))/g, g) + rest;
  let pos = 0;
  for (let seen = 0; pos < out.length && seen < before; pos++) if (out[pos] !== g) seen++;
  return { text: out, caret: pos };
}
