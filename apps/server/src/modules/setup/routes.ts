import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { Email, ErrorBody, FiatT, Language, Name } from '../../lib/schemas.ts';
import { startSession } from '../../plugins/session.ts';
import { MeBody, meOf } from '../auth/routes.ts';
import { runSetup } from './service.ts';

export async function setupRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  r.post(
    '/setup',
    {
      schema: {
        tags: ['setup'],
        body: Type.Object({
          serverName: Name,
          name: Name,
          email: Email,
          password: Type.String({ minLength: 1, maxLength: 1024 }),
          baseCurrency: FiatT,
          language: Language,
        }),
        response: { 200: MeBody, 400: ErrorBody, 403: ErrorBody },
      },
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    },
    async (req, reply) => {
      const { userId } = await runSetup(app, req.body, req.ip);
      await startSession(app, reply, userId, {
        remember: false,
        userAgent: req.headers['user-agent'],
      });
      return meOf(app, userId);
    },
  );
}
