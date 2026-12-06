/** Messages (Paraglide) and locale-aware formatting through @clovolio/core. */
import {
  formatDate,
  formatMonth,
  formatMoney,
  formatPercent,
  parseAmount,
  formatAmountInput,
  type Locale,
} from '@clovolio/core';
import { getLocale, setLocale, locales } from './paraglide/runtime.js';

export { m } from './paraglide/messages.js';
export { getLocale, setLocale, locales };

export const locale = (): Locale => (getLocale() === 'id' ? 'id' : 'en');

export const fmt = {
  money: (v: string, unit: string, compact = true) => formatMoney(v, unit, locale(), { compact }),
  full: (v: string, unit: string) => formatMoney(v, unit, locale()),
  month: (m: string, long = false) => formatMonth(m, locale(), { long }),
  monthName: (m: string) => formatMonth(m, locale(), { long: true, monthOnly: true }),
  date: (iso: string, long = false) => formatDate(iso, locale(), { long }),
  /** A timestamp in the browser's time zone: "Mon, 7 Dec 2026, 16:45". */
  dateTime: (iso: string) => {
    const d = new Date(iso);
    const p = (n: number) => String(n).padStart(2, '0');
    const day = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    return `${formatDate(day, locale(), { long: true })}, ${p(d.getHours())}:${p(d.getMinutes())}`;
  },
  pct: (v: string, signed = false) => formatPercent(v, locale(), { signed }),
  input: (v: string, unit: string) => formatAmountInput(v, unit, locale()),
  parse: (s: string) => parseAmount(s, locale()),
};
