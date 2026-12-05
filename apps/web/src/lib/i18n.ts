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
  pct: (v: string, signed = false) => formatPercent(v, locale(), { signed }),
  input: (v: string, unit: string) => formatAmountInput(v, unit, locale()),
  parse: (s: string) => parseAmount(s, locale()),
};
