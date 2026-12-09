import type { FastifyInstance } from 'fastify';
import { Type } from 'typebox';
import { Decimal } from '../../lib/schemas.ts';
import { requireAuth, userOf } from '../../plugins/guards.ts';
import { buildTimeline } from './service.ts';
import { maskTimeline } from '../../lib/masking.ts';
import { visibility } from '../../lib/visibility.ts';

const NullDecimal = Type.Union([Decimal, Type.Null()]);
const Event = Type.Object({
  id: Type.String(),
  month: Type.String(),
  name: Type.String(),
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
                /** Illiquid assets that month, in the base currency. */
                illiquid: Decimal,
                events: Type.Array(Event),
                lowered: Type.Array(Lowered),
              }),
            ),
            max: Decimal,
            /** Illiquid assets in the latest month. */
            illiquidLatest: Decimal,
            /** Viewer with amounts hidden: values are percents of the largest month. */
            masked: Type.Boolean(),
          }),
        },
      },
      preValidation: requireAuth,
    },
    async (req) => {
      const [t, vis] = await Promise.all([
        buildTimeline(app.clovolio.db, app.clovolio.prices, userOf(req).householdId),
        visibility(app, req),
      ]);
      return vis.amounts ? { ...t, masked: false } : maskTimeline(t);
    },
  );
}
