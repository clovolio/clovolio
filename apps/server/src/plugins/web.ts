import { existsSync } from 'node:fs';
import type { ServerResponse } from 'node:http';
import { join } from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';

/** Serve the built SPA: hashed assets cached for a year, index.html for every other GET. */
export async function webPlugin(app: FastifyInstance, root: string): Promise<void> {
  if (!existsSync(join(root, 'index.html'))) {
    app.log.warn({ root }, 'web app not found; only the API is served');
    return;
  }
  await app.register(fastifyStatic, {
    root,
    wildcard: false,
    index: false,
    setHeaders(res, path) {
      (res as unknown as ServerResponse).setHeader(
        'cache-control',
        /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache',
      );
    },
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.method !== 'GET' || req.url.startsWith('/api/')) {
      return reply.status(404).send({ error: { code: 'not_found', message: 'No such endpoint.' } });
    }
    const path = req.url.split('?')[0]!;
    if (/\.[a-z0-9]+$/i.test(path)) return reply.status(404).send('Not found');
    return reply.header('cache-control', 'no-cache').sendFile('index.html');
  });
}
