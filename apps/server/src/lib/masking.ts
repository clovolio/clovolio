/**
 * Server-side masking for viewers (doc 01 §7.2, doc 06 §8): when the owner hides amounts, every
 * amount leaves the server only as a percent of a reference, with the unit "%". The shapes stay
 * the same so the web app renders them with the same components.
 */
import { PERCENT_UNIT as P, percentOf } from '@clovolio/core';

interface Evaluation {
  unit: string;
  current: string;
  target: string;
  freeAboveFloor: string | null;
  shortBy: string | null;
  toGo: string | null;
}
interface GoalLike {
  currency: string;
  amount: string;
  evaluation: Evaluation;
  plan: { details: Record<string, unknown> } | null;
  lesson: unknown;
  pace: { perMonthNeeded: string; behindBy: string | null } | null;
}

const PLAN_AMOUNTS = ['amount', 'perMonth', 'newAmount', 'oldAmount', 'shortBy', 'from', 'to'];

function maskDetails(d: Record<string, unknown>, ref: string): Record<string, unknown> {
  const out: Record<string, unknown> = { ...d, unit: P };
  for (const [k, v] of Object.entries(d)) {
    if (k === 'unit' || k === 'months' || k === 'backBy') continue;
    // Every other value is dropped unless it is a known amount, which becomes a percent.
    if (PLAN_AMOUNTS.includes(k) && typeof v === 'string' && /^-?\d+(\.\d+)?$/.test(v))
      out[k] = percentOf(v, ref);
    else delete out[k];
  }
  return out;
}

export function maskGoal<G extends GoalLike>(g: G, vis: { amounts: boolean; notes: boolean }): G {
  const out = vis.notes ? g : { ...g, lesson: null };
  if (vis.amounts) return out;
  const ref = g.evaluation.target;
  const e = g.evaluation;
  return {
    ...out,
    currency: P,
    amount: '100',
    // Plan details carry amounts (move, save per month, new floor): percents of the target.
    plan: out.plan && { ...out.plan, details: maskDetails(out.plan.details, ref) },
    evaluation: {
      ...e,
      unit: P,
      current: percentOf(e.current, ref),
      target: '100',
      freeAboveFloor: percentOf(e.freeAboveFloor, ref),
      shortBy: percentOf(e.shortBy, ref),
      toGo: percentOf(e.toGo, ref),
    },
    pace: g.pace && {
      ...g.pace,
      perMonthNeeded: percentOf(g.pace.perMonthNeeded, ref),
      behindBy: percentOf(g.pace.behindBy, ref),
    },
  };
}

interface SummaryLike {
  total: string | null;
  change: { abs: string; pct: string | null } | null;
  allocation: { assetClass: string; value: string; pct: number }[];
  lifeEventsTotal: string;
  inCurrencies: { code: string; total: string | null; changeAbs: string | null }[];
}

/** Totals become null; the change keeps only its percent; allocation keeps only shares. */
export function maskSummary<S extends SummaryLike>(s: S): S & { masked: boolean } {
  return {
    ...s,
    total: null,
    change: s.change && { abs: s.change.pct ?? '0', pct: s.change.pct },
    allocation: s.allocation.map((a) => ({ ...a, value: String(a.pct) })),
    lifeEventsTotal: '0',
    inCurrencies: s.inCurrencies.map((c) => ({ ...c, total: null, changeAbs: null })),
    masked: true,
  };
}

interface TimelineLike {
  baseCurrency: string;
  bars: {
    liquid: string | null;
    lifeCumulative: string;
    events: { amountBase: string }[];
    lowered: { from: string; to: string }[];
  }[];
  max: string;
  lifeTotal: string;
}

/** Bars as a percent of the largest month: the shape stays, the amounts go. */
export function maskTimeline<T extends TimelineLike>(t: T): T & { masked: boolean } {
  const ref = t.max;
  return {
    ...t,
    baseCurrency: P,
    bars: t.bars.map((b) => ({
      ...b,
      liquid: percentOf(b.liquid, ref),
      lifeCumulative: percentOf(b.lifeCumulative, ref),
      events: b.events.map((e) => ({ ...e, amountBase: percentOf(e.amountBase, ref) })),
      lowered: b.lowered.map((l) => ({ ...l, from: '100', to: percentOf(l.to, l.from) })),
    })),
    max: '100',
    lifeTotal: percentOf(t.lifeTotal, ref),
    masked: true,
  };
}
