import type { FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import {
  type AssetClass,
  MissingRateError,
  allocation,
  change,
  convert,
  currentMonth,
  isDue,
  mergeRates,
  snapshotTotals,
} from '@clovolio/core';
import { displayCurrencies } from '../settings/repo.ts';
import { illiquidTotals } from '../timeline/service.ts';
import { Decimal } from '../../lib/schemas.ts';
import { requireAuth, userOf } from '../../plugins/guards.ts';
import { findHousehold } from '../auth/repo.ts';
import { latestSaved, monthsBeingEdited } from '../checkins/repo.ts';
import { listHoldings } from '../platforms/repo.ts';
import { maskSummary } from '../../lib/masking.ts';
import { visibility } from '../../lib/visibility.ts';

const NullDecimal = Type.Union([Decimal, Type.Null()]);

/** Totals for the net worth card, summary strip and allocation (computed in core, never SQL). */
export async function summaryRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/summary',
    {
      schema: {
        tags: ['summary'],
        response: {
          200: Type.Object({
            baseCurrency: Type.String(),
            currentMonth: Type.String(),
            latestMonth: Type.Union([Type.String(), Type.Null()]),
            /** The saved month the change is measured against. */
            previousMonth: Type.Union([Type.String(), Type.Null()]),
            due: Type.Boolean(),
            /** A saved month reopened for editing (the latest one), or null. */
            editing: Type.Union([Type.String(), Type.Null()]),
            total: NullDecimal,
            change: Type.Union([Type.Object({ abs: Decimal, pct: NullDecimal }), Type.Null()]),
            allocation: Type.Array(
              Type.Object({ assetClass: Type.String(), value: Decimal, pct: Type.Integer() }),
            ),
            /** Illiquid assets (house, car…) in the latest saved month, else this month. */
            illiquidTotal: Decimal,
            illiquidCount: Type.Integer(),
            rates: Type.Record(Type.String(), Decimal),
            inCurrencies: Type.Array(
              Type.Object({ code: Type.String(), total: NullDecimal, changeAbs: NullDecimal }),
            ),
            /** Viewer with amounts hidden: totals are null, change.abs and allocation are percents. */
            masked: Type.Boolean(),
          }),
        },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      const { db, clock, config } = app.clovolio;
      const hh = userOf(req).householdId;
      const [house, holdings, saved, display, cached, edits] = await Promise.all([
        findHousehold(db, hh),
        listHoldings(db, hh),
        latestSaved(db, hh, 2),
        displayCurrencies(db, hh),
        app.clovolio.prices.cachedRates(),
        monthsBeingEdited(db, hh),
      ]);
      const base = house.base_currency;
      const now = currentMonth(clock.now(), config.tz);
      const illiquid = await illiquidTotals(
        db,
        app.clovolio.prices,
        hh,
        base,
        saved[0]?.month ?? now,
        saved[0]?.rates,
      );
      const placed = holdings.map((h) => ({
        id: h.id,
        platformId: h.platform_id,
        assetClass: h.asset_class as AssetClass,
        unit: h.unit,
      }));
      const totals = (i: number) => {
        const s = saved[i];
        if (!s) return null;
        try {
          return snapshotTotals(placed, s.values, s.rates, base);
        } catch (e) {
          if (e instanceof MissingRateError) return null;
          throw e;
        }
      };
      const cur = totals(0);
      const prev = totals(1);
      const chg = cur && prev ? change(cur.total, prev.total) : null;
      // Frozen month rates first; the price cache fills display currencies the month did not freeze.
      const rates = mergeRates(cached, saved[0]?.rates);
      const inCode = (v: string | null | undefined, code: string) => {
        if (v === null || v === undefined) return null;
        try {
          return convert(v, base, code, rates);
        } catch (e) {
          if (e instanceof MissingRateError) return null;
          throw e;
        }
      };
      const out = {
        baseCurrency: base,
        currentMonth: now,
        latestMonth: saved[0]?.month ?? null,
        previousMonth: saved[1]?.month ?? null,
        // A saved month reopened for editing is not due again: it only needs saving.
        due: isDue(saved[0]?.month ?? null, now) && !edits.includes(now),
        editing: edits.at(-1) ?? null,
        total: cur?.total ?? null,
        change: chg,
        allocation: cur ? allocation(cur.byClass) : [],
        illiquidTotal: illiquid.total,
        illiquidCount: illiquid.count,
        rates: saved[0]?.rates ?? {},
        inCurrencies: [base, ...display].map((code) => ({
          code,
          total: inCode(cur?.total, code),
          changeAbs: inCode(chg?.abs, code),
        })),
      };
      const vis = await visibility(app, req);
      return vis.amounts ? { ...out, masked: false } : maskSummary(out);
    },
  );
}
