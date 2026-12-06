/** Months are 'YYYY-MM' strings. */

export type Month = string;

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;

export const isMonth = (m: string): boolean => MONTH.test(m);

function toIndex(m: Month): number {
  const match = MONTH.exec(m);
  if (!match) throw new RangeError(`Not a month: ${m}`);
  return Number(match[1]) * 12 + (Number(match[2]) - 1); // not money
}

function fromIndex(i: number): Month {
  const y = Math.floor(i / 12);
  const mo = (i % 12) + 1;
  return `${String(y).padStart(4, '0')}-${String(mo).padStart(2, '0')}`;
}

export const addMonths = (m: Month, n: number): Month => fromIndex(toIndex(m) + n);

export function compareMonths(a: Month, b: Month): -1 | 0 | 1 {
  const d = toIndex(a) - toIndex(b);
  return d < 0 ? -1 : d > 0 ? 1 : 0;
}

/** Whole months from a to b (b later → positive). */
export const monthsBetween = (a: Month, b: Month): number => toIndex(b) - toIndex(a);

/** The current month in a time zone (default WIB). */
export function currentMonth(now: Date, timeZone = 'Asia/Jakarta'): Month {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
  }).formatToParts(now);
  const y = parts.find((p) => p.type === 'year')!.value;
  const mo = parts.find((p) => p.type === 'month')!.value;
  return `${y}-${mo}`;
}

/** A check-in is due from the 1st of each month until that month is saved. */
export function isDue(latestSavedMonth: Month | null, current: Month): boolean {
  return latestSavedMonth === null || compareMonths(latestSavedMonth, current) < 0;
}
