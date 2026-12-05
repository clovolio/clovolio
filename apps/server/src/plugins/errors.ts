import type { FastifyError, FastifyInstance } from 'fastify';
import { AppError } from '../lib/errors.ts';

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | AppError, req, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.status).send({
        error: {
          code: err.code,
          message: err.message,
          ...(err.details !== undefined ? { details: err.details } : {}),
        },
      });
    }
    if ((err as FastifyError).validation) {
      return reply.status(400).send({
        error: {
          code: 'validation',
          message: 'Some fields are not valid.',
          details: (err as FastifyError).validation,
        },
      });
    }
    const status = (err as FastifyError).statusCode ?? 500;
    if (status >= 500) {
      req.log.error({ err }, 'request failed');
      return reply
        .status(500)
        .send({ error: { code: 'internal', message: 'Something went wrong on the server.' } });
    }
    return reply
      .status(status)
      .send({ error: { code: (err as FastifyError).code ?? 'error', message: err.message } });
  });

  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'No such endpoint.' } });
    }
    return reply.status(404).send('Not found');
  });
}
