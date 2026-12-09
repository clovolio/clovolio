import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { Evaluation } from '../goals/routes.ts';
import {
  AssetClassT,
  Decimal,
  ErrorBody,
  MonthParam,
  MonthParams,
  PositiveDecimal,
  Version,
} from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { PlatformList } from '../platforms/routes.ts';
import { checkinService } from './service.ts';

const Status = Type.Union([Type.Literal('draft'), Type.Literal('saved')]);
const Origin = Type.Union([
  Type.Literal('live'),
  Type.Literal('backfilled'),
  Type.Literal('imported'),
]);
const Amounts = Type.Record(Type.String(), Decimal);
const NullableString = Type.Union([Type.String(), Type.Null()]);
const NullDecimal = Type.Union([Decimal, Type.Null()]);

export const RealignT = Type.Object({
  gap: Decimal,
  move: Type.Object({ amount: Decimal, holdingId: NullableString, holdingBaseValue: NullDecimal }),
  save: Type.Object({ months: Type.Integer(), perMonth: Decimal, backBy: Type.String() }),
  lower: Type.Object({ newAmount: Decimal }),
});

const Snapshot = Type.Object({
  id: Type.String(),
  month: Type.String(),
  status: Status,
  origin: Origin,
  note: NullableString,
  version: Type.Integer(),
  savedAt: NullableString,
  values: Amounts,
  rates: Amounts,
  rateSources: Type.Record(Type.String(), Type.String()),
});

const Result = Type.Object({ month: Type.String(), status: Status, version: Type.Integer() });

export async function checkinRoutes(app: FastifyInstance): Promise<void> {
  const svc = checkinService(app);
  const r = app.withTypeProvider<TypeBoxTypeProvider>();

  r.get(
    '/checkins',
    {
      schema: {
        tags: ['checkins'],
        querystring: Type.Object({
          cursor: Type.Optional(MonthParam),
          limit: Type.Optional(Type.Integer({ minimum: 1, maximum: 120, default: 24 })),
        }),
        response: {
          200: Type.Object({
            items: Type.Array(
              Type.Object({
                month: Type.String(),
                status: Status,
                origin: Origin,
                savedAt: NullableString,
                version: Type.Integer(),
                total: Type.Union([Decimal, Type.Null()]),
                /** Corrected after it was first saved. */
                edited: Type.Boolean(),
                /** Reopened and not saved again yet. */
                editing: Type.Boolean(),
              }),
            ),
            nextCursor: NullableString,
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.list(userOf(req).householdId, req.query.cursor, req.query.limit ?? 24),
  );

  r.get(
    '/checkins/:month',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        response: {
          200: Type.Intersect([
            Snapshot,
            Type.Object({ total: Type.Union([Decimal, Type.Null()]) }),
          ]),
          404: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.get(userOf(req).householdId, req.params.month),
  );

  r.get(
    '/checkins/:month/form',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        response: {
          200: Type.Object({
            month: Type.String(),
            currentMonth: Type.String(),
            baseCurrency: Type.String(),
            checkin: Type.Union([Snapshot, Type.Null()]),
            previous: Type.Union([
              Type.Object({ month: Type.String(), values: Amounts, rates: Amounts }),
              Type.Null(),
            ]),
            platforms: PlatformList.properties.items,
            cachedRates: Amounts,
            origin: Origin,
            historyRates: Amounts,
            historySources: Type.Record(Type.String(), Type.String()),
            /** A saved month reopened for a correction (cancel restores the saved version). */
            editing: Type.Boolean(),
            availableMonths: Type.Array(Type.String()),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.form(userOf(req).householdId, req.params.month),
  );

  r.put(
    '/checkins/:month/draft',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        body: Type.Object({
          version: Type.Optional(Version),
          note: Type.Optional(Type.Union([Type.String({ maxLength: 500 }), Type.Null()])),
          values: Type.Record(Type.String({ maxLength: 64 }), Type.String({ maxLength: 64 }), {
            maxProperties: 2000,
          }),
          rates: Type.Record(Type.String({ maxLength: 16 }), PositiveDecimal, {
            maxProperties: 200,
          }),
        }),
        response: { 200: Result, 400: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.saveDraft(userOf(req).householdId, req.params.month, req.body),
  );

  r.post(
    '/checkins/:month/save',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        body: Type.Object({
          version: Version,
          moves: Type.Optional(
            Type.Record(Type.String({ maxLength: 64 }), Type.String({ maxLength: 64 }), {
              maxProperties: 500,
            }),
          ),
          plans: Type.Optional(
            Type.Array(
              Type.Object({
                goalId: Type.String({ maxLength: 64 }),
                option: Type.Enum(['move', 'save', 'lower']),
                months: Type.Optional(Type.Integer({ minimum: 1, maximum: 12 })),
                note: Type.String({ maxLength: 1000 }),
              }),
              { maxItems: 50 },
            ),
          ),
        }),
        response: { 200: Result, 400: ErrorBody, 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.save(userOf(req).householdId, req.params.month, req.body, userOf(req).id),
  );

  for (const [path, action] of [
    ['/checkins/:month/reopen', 'reopen'],
    ['/checkins/:month/cancel-edit', 'cancelEdit'],
  ] as const)
    r.post(
      path,
      {
        schema: {
          tags: ['checkins'],
          params: MonthParams,
          body: Type.Object({ version: Version }),
          response: { 200: Result, 404: ErrorBody, 409: ErrorBody },
        },
        preValidation: requireOwner,
      },
      async (req) => svc[action](userOf(req).householdId, req.params.month, req.body.version),
    );

  r.post(
    '/checkins/:month/review',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        body: Type.Object({ version: Version }),
        response: {
          200: Type.Object({
            month: Type.String(),
            origin: Origin,
            baseCurrency: Type.String(),
            total: NullDecimal,
            previousMonth: NullableString,
            change: Type.Union([Type.Object({ abs: Decimal, pct: NullDecimal }), Type.Null()]),
            goals: Type.Array(
              Type.Object({
                id: Type.String(),
                name: Type.String(),
                kind: Type.Enum(['floor', 'target']),
                measure: Type.Enum(['classes', 'btc', 'stable_usdt', 'gold_oz']),
                classes: Type.Array(AssetClassT),
                currency: Type.String(),
                amount: Decimal,
                evaluation: Evaluation,
                /** The same goal at the previous saved month, with the change since. */
                previous: Type.Union([
                  Type.Object({
                    month: Type.String(),
                    current: Decimal,
                    change: Type.Union([
                      Type.Object({ abs: Decimal, pct: NullDecimal }),
                      Type.Null(),
                    ]),
                  }),
                  Type.Null(),
                ]),
                /** Already has a realign plan for this month (no new plan needed). */
                planned: Type.Boolean(),
                realign: Type.Union([RealignT, Type.Null()]),
                lesson: Type.Union([
                  Type.Object({ month: Type.String(), text: Type.String() }),
                  Type.Null(),
                ]),
              }),
            ),
            newHoldings: Type.Array(
              Type.Object({
                id: Type.String(),
                name: Type.String(),
                assetClass: AssetClassT,
                unit: Type.String(),
                amount: Decimal,
                baseValue: NullDecimal,
              }),
            ),
            moveSources: Type.Array(
              Type.Object({
                id: Type.String(),
                name: Type.String(),
                assetClass: AssetClassT,
                platformId: Type.String(),
              }),
            ),
          }),
          400: ErrorBody,
          404: ErrorBody,
          409: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.review(userOf(req).householdId, req.params.month, req.body.version),
  );
}
