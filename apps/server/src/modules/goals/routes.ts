import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import {
  AssetClassT,
  Decimal,
  ErrorBody,
  IdParams,
  MonthParam,
  Name,
  UnitT,
  Version,
} from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
import { goalService } from './service.ts';
import { maskGoal } from '../../lib/masking.ts';
import { visibility } from '../../lib/visibility.ts';

const Kind = Type.Union([Type.Literal('floor'), Type.Literal('target')]);
const Measure = Type.Union([
  Type.Literal('classes'),
  Type.Literal('btc'),
  Type.Literal('stable_usdt'),
  Type.Literal('gold_oz'),
]);
const NullDecimal = Type.Union([Decimal, Type.Null()]);

export const Evaluation = Type.Object({
  status: Type.Enum(['safe', 'below_floor', 'reached', 'in_progress', 'no_data']),
  unit: Type.String(),
  current: Decimal,
  target: Decimal,
  pct: Type.Integer(),
  ok: Type.Boolean(),
  broken: Type.Boolean(),
  freeAboveFloor: NullDecimal,
  shortBy: NullDecimal,
  toGo: NullDecimal,
});

const Goal = Type.Object({
  id: Type.String(),
  name: Type.String(),
  kind: Kind,
  measure: Measure,
  classes: Type.Array(AssetClassT),
  currency: Type.String(),
  amount: Decimal,
  targetMonth: Type.Union([Type.String(), Type.Null()]),
  sort: Type.Integer(),
  version: Type.Integer(),
  evaluation: Evaluation,
  plan: Type.Union([
    Type.Object({
      month: Type.String(),
      option: Type.Enum(['move', 'save', 'lower']),
      details: Type.Record(Type.String(), Type.Unknown()),
    }),
    Type.Null(),
  ]),
  lesson: Type.Union([Type.Object({ month: Type.String(), text: Type.String() }), Type.Null()]),
  pace: Type.Union([
    Type.Object({
      monthsLeft: Type.Integer(),
      perMonthNeeded: Decimal,
      reached: Type.Boolean(),
      onPace: Type.Union([Type.Boolean(), Type.Null()]),
      behindBy: Type.Union([Decimal, Type.Null()]),
    }),
    Type.Null(),
  ]),
});

const Coach = Type.Object({
  kind: Type.Enum(['no_goals', 'no_data', 'all_safe', 'floor_broken']),
  goalName: Type.Optional(Type.String()),
});

const GoalFields = {
  name: Name,
  kind: Kind,
  measure: Measure,
  classes: Type.Optional(Type.Array(AssetClassT, { maxItems: 7 })),
  currency: Type.Optional(UnitT),
  amount: Type.String({ maxLength: 64 }),
  targetMonth: Type.Optional(Type.Union([MonthParam, Type.Null()])),
};

export async function goalRoutes(app: FastifyInstance): Promise<void> {
  const svc = goalService(app);
  const r = app.withTypeProvider<TypeBoxTypeProvider>();

  r.get(
    '/goals',
    {
      schema: {
        tags: ['goals'],
        response: {
          200: Type.Object({
            latestMonth: Type.Union([Type.String(), Type.Null()]),
            coach: Coach,
            items: Type.Array(Goal),
            /** Amounts are percents of each goal's target (viewer with amounts hidden). */
            masked: Type.Boolean(),
          }),
        },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      const [res, vis] = await Promise.all([
        svc.list(userOf(req).householdId),
        visibility(app, req),
      ]);
      return { ...res, items: res.items.map((g) => maskGoal(g, vis)), masked: !vis.amounts };
    },
  );

  r.post(
    '/goals',
    {
      schema: {
        tags: ['goals'],
        body: Type.Object(GoalFields),
        response: { 201: Type.Object({ id: Type.String() }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) =>
      reply.status(201).send({ id: await svc.create(userOf(req).householdId, req.body) }),
  );

  r.patch(
    '/goals/:id',
    {
      schema: {
        tags: ['goals'],
        params: IdParams,
        body: Type.Object({
          version: Version,
          name: Type.Optional(GoalFields.name),
          kind: Type.Optional(Kind),
          measure: Type.Optional(Measure),
          classes: GoalFields.classes,
          currency: GoalFields.currency,
          amount: Type.Optional(GoalFields.amount),
          targetMonth: GoalFields.targetMonth,
          reason: Type.Optional(Type.Union([Type.String({ maxLength: 500 }), Type.Null()])),
        }),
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
      await svc.update(userOf(req).householdId, req.params.id, req.body);
      return { ok: true as const };
    },
  );

  r.get(
    '/goals/:id/history',
    {
      schema: {
        tags: ['goals'],
        params: IdParams,
        response: {
          200: Type.Object({
            items: Type.Array(
              Type.Object({
                id: Type.String(),
                month: Type.String(),
                field: Type.Enum(['amount', 'target_month', 'classes']),
                oldValue: Type.Union([Type.String(), Type.Null()]),
                newValue: Type.Union([Type.String(), Type.Null()]),
                reason: Type.Union([Type.String(), Type.Null()]),
                createdAt: Type.String(),
              }),
            ),
          }),
          404: ErrorBody,
        },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      const [res, vis] = await Promise.all([
        svc.history(userOf(req).householdId, req.params.id),
        visibility(app, req),
      ]);
      if (vis.amounts && vis.notes) return res;
      return {
        items: res.items.map((h) => ({
          ...h,
          ...(vis.amounts || h.field !== 'amount' ? {} : { oldValue: null, newValue: null }),
          ...(vis.notes ? {} : { reason: null }),
        })),
      };
    },
  );

  r.delete(
    '/goals/:id',
    {
      schema: {
        tags: ['goals'],
        params: IdParams,
        querystring: Type.Object({ version: Version }),
        response: { 200: Type.Object({ ok: Type.Literal(true) }), 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.archive(userOf(req).householdId, req.params.id, req.query.version);
      return { ok: true as const };
    },
  );
}
