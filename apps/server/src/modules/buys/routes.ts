/** Buy check and cooling off. */
import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import {
  type AssetClass,
  MissingRateError,
  buyCheck,
  dec,
  isAssetClass,
  isDecimalString,
  mergeRates,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { Decimal, ErrorBody, FiatT, IdParams, Name, Version } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { latestSaved } from '../checkins/repo.ts';
import { listGoals } from '../goals/repo.ts';
import { latestLessons } from '../notes/repo.ts';
import { listHoldings } from '../platforms/repo.ts';

export const COOLING_MS = 48 * 60 * 60 * 1000;

const PaysFrom = Type.String({
  pattern: /^(class:[a-z]+|holding:[\w-]+)$/.source,
  description: "'class:<asset class>' or 'holding:<id>'",
});
const Effect = Type.Object({
  goalId: Type.String(),
  name: Type.String(),
  unit: Type.String(),
  have: Decimal,
  floor: Decimal,
  after: Decimal,
  breaks: Type.Boolean(),
  shortBy: Type.Union([Decimal, Type.Null()]),
  surplus: Decimal,
});
const Buy = Type.Object({
  id: Type.String(),
  what: Type.String(),
  amount: Decimal,
  unit: Type.String(),
  paysFrom: Type.String(),
  status: Type.Enum(['cooling', 'bought', 'cancelled', 'logged']),
  coolingUntil: Type.Union([Type.String(), Type.Null()]),
  coolingEnded: Type.Boolean(),
  createdAt: Type.String(),
  version: Type.Integer(),
});

export async function buyRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db, clock, prices } = app.clovolio;

  function parsePaysFrom(p: string) {
    const [kind, v] = p.split(':') as [string, string];
    if (kind === 'class') {
      if (!isAssetClass(v)) throw badRequest('invalid_source', 'Unknown asset class.');
      return { assetClass: v as AssetClass };
    }
    return { holdingId: v };
  }
  function checkAmount(a: string) {
    if (!isDecimalString(a) || !dec(a).isPositive() || dec(a).isZero())
      throw badRequest('invalid_amount', 'Enter an amount above zero.');
  }

  r.post(
    '/buys/check',
    {
      schema: {
        tags: ['buys'],
        body: Type.Object({
          amount: Type.String({ maxLength: 64 }),
          unit: FiatT,
          paysFrom: PaysFrom,
        }),
        response: {
          200: Type.Object({
            hasData: Type.Boolean(),
            breaks: Type.Boolean(),
            available: Type.Union([Decimal, Type.Null()]),
            affected: Type.Array(Effect),
            lesson: Type.Union([
              Type.Object({ goalId: Type.String(), month: Type.String(), text: Type.String() }),
              Type.Null(),
            ]),
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      checkAmount(req.body.amount);
      const hh = userOf(req).householdId;
      const [goals, holdings, latest, lessons, cache] = await Promise.all([
        listGoals(db, hh),
        listHoldings(db, hh),
        latestSaved(db, hh, 1),
        latestLessons(db, hh),
        prices.cachedRates(),
      ]);
      const snap = latest[0];
      if (!snap)
        return { hasData: false, breaks: false, available: null, affected: [], lesson: null };
      const paysFrom = parsePaysFrom(req.body.paysFrom);
      try {
        const res = buyCheck({
          goals: goals.map((g) => ({
            id: g.id,
            name: g.name,
            spec: {
              kind: g.kind,
              measure: g.measure,
              classes: g.classes as AssetClass[],
              currency: g.currency,
              amount: g.amount,
            },
          })),
          holdings: holdings.map((h) => ({
            id: h.id,
            assetClass: h.asset_class as AssetClass,
            unit: h.unit,
          })),
          // The month's frozen rates, plus today's cache for a buy currency the month did not use.
          snapshot: { values: snap.values, rates: mergeRates(cache, snap.rates) },
          paysFrom,
          amount: req.body.amount,
          unit: req.body.unit,
        });
        const goalForLesson = res.affected.find((a) => a.breaks) ?? res.affected[0];
        const lesson = goalForLesson ? lessons.get(goalForLesson.goalId) : undefined;
        return {
          hasData: true,
          ...res,
          lesson: lesson ? { goalId: goalForLesson!.goalId, ...lesson } : null,
        };
      } catch (e) {
        if (e instanceof MissingRateError)
          throw badRequest('missing_rates', `No rate for ${e.unit}.`);
        if (e instanceof RangeError) throw badRequest('invalid_source', e.message);
        throw e;
      }
    },
  );

  r.get(
    '/buys',
    {
      schema: { tags: ['buys'], response: { 200: Type.Object({ items: Type.Array(Buy) }) } },
      preValidation: requireOwner,
    },
    async (req) => {
      const now = clock.now().toISOString();
      const rows = await db
        .selectFrom('buys')
        .selectAll()
        .where('household_id', '=', userOf(req).householdId)
        .orderBy('created_at', 'desc')
        .orderBy('id', 'desc')
        .limit(50)
        .execute();
      return {
        items: rows.map((b) => ({
          id: b.id,
          what: b.what,
          amount: b.amount,
          unit: b.unit,
          paysFrom: b.pays_from,
          status: b.status,
          coolingUntil: b.cooling_until,
          coolingEnded: b.status === 'cooling' && !!b.cooling_until && b.cooling_until <= now,
          createdAt: b.created_at,
          version: b.version,
        })),
      };
    },
  );

  r.post(
    '/buys',
    {
      schema: {
        tags: ['buys'],
        body: Type.Object({
          what: Name,
          amount: Type.String({ maxLength: 64 }),
          unit: FiatT,
          paysFrom: PaysFrom,
          cooling: Type.Boolean(),
        }),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      checkAmount(req.body.amount);
      parsePaysFrom(req.body.paysFrom);
      const now = nowIso();
      const id = newId();
      await db
        .insertInto('buys')
        .values({
          id,
          household_id: userOf(req).householdId,
          what: req.body.what.trim(),
          amount: req.body.amount,
          unit: req.body.unit,
          pays_from: req.body.paysFrom,
          status: req.body.cooling ? 'cooling' : 'logged',
          cooling_until: req.body.cooling
            ? new Date(clock.now().getTime() + COOLING_MS).toISOString()
            : null,
          created_at: now,
          updated_at: now,
        })
        .execute();
      return reply.status(201).send({ id });
    },
  );

  r.patch(
    '/buys/:id',
    {
      schema: {
        tags: ['buys'],
        params: IdParams,
        body: Type.Object({ version: Version, status: Type.Enum(['bought', 'cancelled']) }),
        response: {
          200: Type.Object({ ok: Type.Literal(true) }),
          400: ErrorBody,
          404: ErrorBody,
          409: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const b = await db
        .selectFrom('buys')
        .selectAll()
        .where('household_id', '=', hh)
        .where('id', '=', req.params.id)
        .executeTakeFirst();
      if (!b) throw notFound('Buy');
      if (b.status !== 'cooling')
        throw badRequest('not_cooling', 'Only buys in cooling off can be confirmed or cancelled.');
      if (req.body.status === 'bought' && b.cooling_until! > clock.now().toISOString()) {
        throw badRequest('still_cooling', 'Wait until the 48 hours are over.');
      }
      const res = await db
        .updateTable('buys')
        .set({ status: req.body.status, updated_at: nowIso(), version: req.body.version + 1 })
        .where('id', '=', b.id)
        .where('version', '=', req.body.version)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) !== 1) throw conflict();
      return { ok: true as const };
    },
  );
}
