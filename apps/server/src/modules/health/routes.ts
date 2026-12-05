import { sql } from 'kysely';
import type { FastifyInstance } from 'fastify';
import { Type } from 'typebox';

export async function healthRoutes(app: FastifyInstance): Promise<void> {
  app.get(
    '/health',
    {
      schema: {
        tags: ['health'],
        response: {
          200: Type.Object({ status: Type.String(), db: Type.String() }),
          503: Type.Object({ status: Type.String(), db: Type.String() }),
        },
      },
      config: { rateLimit: false },
    },
    async (_req, reply) => {
      try {
        await sql`select 1`.execute(app.clovolio.db);
        return { status: 'ok', db: 'ok' };
      } catch {
        return reply.status(503).send({ status: 'error', db: 'unreachable' });
      }
    },
  );
  app.get(
    '/health/liveness',
    {
      schema: { tags: ['health'], response: { 200: Type.Object({ status: Type.String() }) } },
      config: { rateLimit: false },
    },
    async () => ({ status: 'ok' }),
  );
}
