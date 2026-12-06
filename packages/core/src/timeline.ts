/** Timeline bars (doc 01 §7.9, 05 §8): liquid net worth with cumulative life events on top. */
import { type DecimalString, dec, sum, toDecimalString } from './money.ts';
import { type Month, compareMonths } from './months.ts';

export interface TimelineEvent {
  id: string;
  month: Month;
  name: string;
  category: string;
  /** Amount in the base currency. */
  amountBase: DecimalString;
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
  lifeCumulative: DecimalString;
  events: TimelineEvent[];
  lowered: LoweredFloor[];
}

export function timeline(input: {
  months: readonly { month: Month; total: DecimalString | null }[];
  lifeEvents: readonly TimelineEvent[];
  loweredFloors: readonly LoweredFloor[];
}): {
  bars: TimelineBar[];
  max: DecimalString;
  eventsBeforeFirst: number;
  lifeTotal: DecimalString;
} {
  const months = [...input.months].sort((a, b) => compareMonths(a.month, b.month));
  const events = [...input.lifeEvents].sort((a, b) => compareMonths(a.month, b.month));
  const first = months[0]?.month;
  let max = dec('0');
  const bars = months.map((m) => {
    // Events before the first check-in count in every month (doc 01 §7.9).
    const lifeCumulative = sum(
      events.filter((e) => compareMonths(e.month, m.month) <= 0).map((e) => e.amountBase),
    );
    const height = dec(m.total ?? '0').plus(dec(lifeCumulative));
    if (height.greaterThan(max)) max = height;
    return {
      month: m.month,
      liquid: m.total,
      lifeCumulative,
      events: events.filter((e) => e.month === m.month),
      lowered: input.loweredFloors.filter((l) => l.month === m.month),
    };
  });
  return {
    bars,
    max: toDecimalString(max),
    eventsBeforeFirst: first ? events.filter((e) => compareMonths(e.month, first) < 0).length : 0,
    lifeTotal: sum(events.map((e) => e.amountBase)),
  };
}
