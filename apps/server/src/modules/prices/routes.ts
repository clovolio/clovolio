import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { basePerUnit, dec, usdPerBaseFromUsd, usdPerUnitFromBase } from '@clovolio/core';
import { badRequest } from '../../lib/errors.ts';
import { Decimal, ErrorBody, MonthParam, Ok, PositiveDecimal, UnitT } from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
import { findHousehold } from '../auth/repo.ts';
import { CRYPTO_MIN_INTERVAL_MS, COINGECKO_MONTHLY_LIMIT } from './service.ts';

const NullString = Type.Union([Type.String(), Type.Null()]);
const RefreshResult = Type.Enum([
  'refreshed',
  'too_soon',
  'inactive',
  'disabled',
  'failed',
  'nothing',
]);

export async function priceRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { prices } = app.clovolio;

  async function view(householdId: string) {
    const { db, clock } = app.clovolio;
    const base = (await findHousehold(db, householdId)).base_currency;
    const cache = await prices.cache();
    const usdPerBase = base === 'USD' ? '1' : cache.find((c) => c.unit === base)?.usd_per_unit;
    const now = clock.now().getTime();
    const lastCrypto = await prices.lastRun('crypto');
    return {
      baseCurrency: base,
      units: await prices.unitsInUse(),
      rates: cache.map((c) => ({
        unit: c.unit,
        usdPerUnit: c.usd_per_unit,
        basePerUnit: usdPerBase ? basePerUnit(c.usd_per_unit, usdPerBase) : null,
        source: c.source,
        fetchedAt: c.fetched_at,
        ageMinutes: Math.max(0, Math.floor((now - Date.parse(c.fetched_at)) / 60000)),
        manual: c.source === 'manual',
      })),
      crypto: {
        enabled: prices.cryptoEnabled,
        lastRefresh: lastCrypto,
        nextAllowedAt: lastCrypto
          ? new Date(Date.parse(lastCrypto) + CRYPTO_MIN_INTERVAL_MS).toISOString()
          : null,
        callsThisMonth: await prices.callsThisMonth(),
        monthlyLimit: COINGECKO_MONTHLY_LIMIT,
      },
      fiat: { lastRefresh: await prices.lastRun('fiat') },
    };
  }

  r.get(
    '/prices',
    {
      schema: {
        tags: ['prices'],
        response: {
          200: Type.Object({
            baseCurrency: Type.String(),
            units: Type.Array(Type.String()),
            rates: Type.Array(
              Type.Object({
                unit: Type.String(),
                usdPerUnit: Decimal,
                basePerUnit: Type.Union([Decimal, Type.Null()]),
                source: Type.String(),
                fetchedAt: Type.String(),
                ageMinutes: Type.Integer(),
                manual: Type.Boolean(),
              }),
            ),
            crypto: Type.Object({
              enabled: Type.Boolean(),
              lastRefresh: NullString,
              nextAllowedAt: NullString,
              callsThisMonth: Type.Integer(),
              monthlyLimit: Type.Integer(),
            }),
            fiat: Type.Object({ lastRefresh: NullString }),
          }),
        },
      },
      preValidation: requireAuth,
    },
    async (req) => view(userOf(req).householdId),
  );

  r.post(
    '/prices/refresh',
    {
      schema: {
        tags: ['prices'],
        response: { 200: Type.Object({ crypto: RefreshResult, fiat: RefreshResult }) },
      },
      preValidation: requireOwner,
    },
    async () => ({
      crypto: await prices.refreshCrypto({ force: true }),
      fiat: await prices.refreshFiat(),
    }),
  );

  r.put(
    '/prices/:unit/manual',
    {
      schema: {
        tags: ['prices'],
        params: Type.Object({ unit: UnitT }),
        body: Type.Object({ basePerUnit: PositiveDecimal }),
        response: { 200: Ok, 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      if (dec(req.body.basePerUnit).isZero())
        throw badRequest('invalid_rate', 'Enter a rate above zero.');
      const base = (await findHousehold(app.clovolio.db, userOf(req).householdId)).base_currency;
      const unit = req.params.unit;
      const cache = await prices.cachedRates();
      let usd: string;
      if (unit === base) {
        throw badRequest(
          'invalid_rate',
          'The base currency is 1 by definition; set the rate of USD instead.',
        );
      } else if (unit === 'USD') {
        // "1 USD = n BASE" sets the base's own pivot rate.
        await prices.setManual(base, usdPerBaseFromUsd(req.body.basePerUnit));
        return { ok: true as const };
      } else {
        const usdPerBase = base === 'USD' ? '1' : cache[base];
        if (!usdPerBase) throw badRequest('base_rate_missing', 'Set the USD rate first.');
        usd = usdPerUnitFromBase(req.body.basePerUnit, usdPerBase);
      }
      await prices.setManual(unit, usd);
      return { ok: true as const };
    },
  );

  r.delete(
    '/prices/:unit/manual',
    {
      schema: { tags: ['prices'], params: Type.Object({ unit: UnitT }), response: { 200: Ok } },
      preValidation: requireOwner,
    },
    async (req) => {
      await prices.clearManual(req.params.unit);
      return { ok: true as const };
    },
  );

  r.get(
    '/rates/history',
    {
      schema: {
        tags: ['prices'],
        querystring: Type.Object({ month: MonthParam }),
        response: {
          200: Type.Object({
            month: Type.String(),
            rates: Type.Record(Type.String(), Decimal),
            sources: Type.Record(Type.String(), Type.String()),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => ({
      month: req.query.month,
      ...(await prices.history(req.query.month, await prices.unitsInUse())),
    }),
  );
}
