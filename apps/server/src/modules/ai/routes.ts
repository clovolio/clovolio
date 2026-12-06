import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { ErrorBody, MonthParam, MonthParams } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { aiService } from './service.ts';

const Settings = Type.Object({ enabled: Type.Boolean(), includeNotes: Type.Boolean() });
const Summary = Type.Object({
  month: Type.String(),
  text: Type.String(),
  createdAt: Type.String(),
});

/** Owner-only: summaries may carry amounts, so viewers do not get them. */
export async function aiRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const svc = aiService(app);

  r.get(
    '/ai/settings',
    { schema: { tags: ['ai'], response: { 200: Settings } }, preValidation: requireOwner },
    async (req) => svc.settings(userOf(req).householdId),
  );

  r.put(
    '/ai/settings',
    {
      schema: { tags: ['ai'], body: Settings, response: { 200: Settings } },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      return svc.saveSettings(u.householdId, u.id, req.body);
    },
  );

  r.get(
    '/ai/preview',
    {
      schema: {
        tags: ['ai'],
        querystring: Type.Object({ month: MonthParam }),
        // The exact JSON that would be sent to the provider.
        response: { 200: Type.Object({ payload: Type.Unknown() }), 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      return { payload: await svc.payload(u.householdId, req.query.month, u.language) };
    },
  );

  r.get(
    '/checkins/:month/summary',
    {
      schema: {
        tags: ['ai'],
        params: MonthParams,
        response: { 200: Type.Object({ summary: Type.Union([Summary, Type.Null()]) }) },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      return { summary: await svc.stored(u.householdId, req.params.month, u.language) };
    },
  );

  r.post(
    '/checkins/:month/summary',
    {
      schema: {
        tags: ['ai'],
        params: MonthParams,
        response: { 200: Summary, 400: ErrorBody, 404: ErrorBody, 502: ErrorBody },
      },
      preValidation: requireOwner,
      config: { rateLimit: { max: 10, timeWindow: '1 hour' } },
    },
    async (req) => {
      const u = userOf(req);
      return svc.generate(u.householdId, u.id, req.params.month, u.language);
    },
  );
}
