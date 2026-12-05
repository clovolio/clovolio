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
}

/** 404s: JSON under /api; with the SPA served, other GETs without a file extension get index.html. */
export function registerNotFound(app: FastifyInstance, spa: boolean): void {
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'No such endpoint.' } });
    }
    const path = req.url.split('?')[0]!;
    if (spa && req.method === 'GET' && !/\.[a-z0-9]+$/i.test(path)) {
      return reply.header('cache-control', 'no-cache').sendFile('index.html');
    }
    return reply.status(404).send('Not found');
  });
}
