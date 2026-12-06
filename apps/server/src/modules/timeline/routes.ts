import type { FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import { Decimal } from '../../lib/schemas.ts';
import { requireAuth, userOf } from '../../plugins/guards.ts';
import { buildTimeline } from './service.ts';

const NullDecimal = Type.Union([Decimal, Type.Null()]);
const Event = Type.Object({
  id: Type.String(),
  month: Type.String(),
  name: Type.String(),
  category: Type.String(),
  amountBase: Decimal,
});
const Lowered = Type.Object({
  month: Type.String(),
  goalName: Type.String(),
  from: Decimal,
  to: Decimal,
});

export async function timelineRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/timeline',
    {
      schema: {
        tags: ['timeline'],
        response: {
          200: Type.Object({
            baseCurrency: Type.String(),
            bars: Type.Array(
              Type.Object({
                month: Type.String(),
                liquid: NullDecimal,
                lifeCumulative: Decimal,
                events: Type.Array(Event),
                lowered: Type.Array(Lowered),
              }),
            ),
            max: Decimal,
            eventsBeforeFirst: Type.Integer(),
            lifeTotal: Decimal,
            unconverted: Type.Array(Type.String()),
          }),
        },
      },
      preHandler: requireAuth,
    },
    async (req) => buildTimeline(app.clovolio.db, app.clovolio.prices, userOf(req).householdId),
  );
}
