import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import {
  Decimal,
  ErrorBody,
  MonthParam,
  MonthParams,
  PositiveDecimal,
  Version,
} from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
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
              }),
            ),
            nextCursor: NullableString,
          }),
        },
      },
      preHandler: requireAuth,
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
      preHandler: requireAuth,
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
          }),
        },
      },
      preHandler: requireOwner,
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
      preHandler: requireOwner,
    },
    async (req) => svc.saveDraft(userOf(req).householdId, req.params.month, req.body),
  );

  r.post(
    '/checkins/:month/save',
    {
      schema: {
        tags: ['checkins'],
        params: MonthParams,
        body: Type.Object({ version: Version }),
        response: { 200: Result, 400: ErrorBody, 404: ErrorBody, 409: ErrorBody },
      },
      preHandler: requireOwner,
    },
    async (req) => svc.save(userOf(req).householdId, req.params.month, req.body.version),
  );
}
