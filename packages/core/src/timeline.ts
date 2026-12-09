/** Timeline bars: liquid net worth with illiquid assets on top, and life events as pins. */
import { type DecimalString, cmp, dec, toDecimalString } from './money.ts';
import { change } from './totals.ts';
import { type Month, compareMonths } from './months.ts';

/** A life event: what happened and when (a pilgrimage, a new baby). It marks the month only. */
export interface TimelineEvent {
  id: string;
  month: Month;
  name: string;
}

export interface LoweredFloor {
  month: Month;
  goalName: string;
  from: DecimalString;
  to: DecimalString;
}

export interface TimelineBar {
  month: Month;
  /** null when the month's total could not be computed (a rate is missing). */
  liquid: DecimalString | null;
  /** Illiquid assets (house, car…) that month, in the base currency. */
  illiquid: DecimalString;
  events: TimelineEvent[];
  lowered: LoweredFloor[];
}

export function timeline(input: {
  months: readonly { month: Month; total: DecimalString | null }[];
  lifeEvents: readonly TimelineEvent[];
  /** Illiquid asset value per month in the base currency; months not listed have none. */
  illiquid: Readonly<Record<Month, DecimalString>>;
  loweredFloors: readonly LoweredFloor[];
}): { bars: TimelineBar[]; max: DecimalString; illiquidLatest: DecimalString } {
  const months = [...input.months].sort((a, b) => compareMonths(a.month, b.month));
  const events = [...input.lifeEvents].sort((a, b) => compareMonths(a.month, b.month));
  let max = dec('0');
  const bars = months.map((m) => {
    const illiquid = input.illiquid[m.month] ?? '0';
    const height = dec(m.total ?? '0').plus(dec(illiquid));
    if (height.greaterThan(max)) max = height;
    return {
      month: m.month,
      liquid: m.total,
      illiquid,
      events: events.filter((e) => e.month === m.month),
      lowered: input.loweredFloors.filter((l) => l.month === m.month),
    };
  });
  return { bars, max: toDecimalString(max), illiquidLatest: bars.at(-1)?.illiquid ?? '0' };
}

export interface MonthTotal {
  month: Month;
  total: DecimalString;
}

/**
 * Headline figures for the timeline: the latest saved total against the month before, the same
 * month a year earlier and the all-time peak (the first month it was reached). Months without a
 * total are skipped; `fromPeak` is null while the latest month is the peak.
 */
export function historyStats(months: readonly { month: Month; total: DecimalString | null }[]): {
  latest: MonthTotal;
  vsPrevious: ReturnType<typeof change>;
  vsYearAgo: ReturnType<typeof change>;
  peak: MonthTotal;
  fromPeak: ReturnType<typeof change>;
} | null {
  const known = months
    .filter((m): m is MonthTotal => m.total !== null)
    .sort((a, b) => compareMonths(a.month, b.month));
  const latest = known.at(-1);
  if (!latest) return null;
  const previous = known.at(-2) ?? null;
  const [y, mm] = latest.month.split('-');
  const yearAgo = known.find((m) => m.month === `${String(Number(y) - 1)}-${mm}`) ?? null; // not money
  const peak = known.reduce((p, m) => (cmp(m.total, p.total) > 0 ? m : p));
  return {
    latest,
    vsPrevious: previous && change(latest.total, previous.total),
    vsYearAgo: yearAgo && change(latest.total, yearAgo.total),
    peak,
    fromPeak: peak.month === latest.month ? null : change(latest.total, peak.total),
  };
}
