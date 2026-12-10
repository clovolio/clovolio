import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { FastifyInstance, FastifyRequest } from 'fastify';
import { isHttps } from '../config.ts';
import { AppError } from '../lib/errors.ts';

/** The exact CSP (no inline scripts or styles), plus safe defaults that do not loosen it. */
export const CSP_DIRECTIVES = {
  defaultSrc: ["'self'"],
  scriptSrc: ["'self'"],
  styleSrc: ["'self'"],
  imgSrc: ["'self'", 'data:'],
  fontSrc: ["'self'"],
  connectSrc: ["'self'"],
  manifestSrc: ["'self'"],
  workerSrc: ["'self'"],
  objectSrc: ["'none'"],
  baseUri: ["'self'"],
  formAction: ["'self'"],
  frameAncestors: ["'none'"],
};

const MUTATING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * True for a request routed to an API route. Decided on the matched route, not the raw URL:
 * the router decodes the path, so "/%61pi/..." reaches the same handler as "/api/...".
 */
export const isApiRoute = (req: FastifyRequest): boolean =>
  req.routeOptions.url?.startsWith('/api/') ?? false;

export async function securityPlugin(app: FastifyInstance): Promise<void> {
  const https = isHttps(app.clovolio.config);
  await app.register(helmet, {
    // No upgrade-insecure-requests: plain-http LAN installs would break (they get a warning banner instead).
    contentSecurityPolicy: { useDefaults: false, directives: CSP_DIRECTIVES },
    strictTransportSecurity: https ? { maxAge: 15552000, includeSubDomains: false } : false,
    crossOriginEmbedderPolicy: false,
  });

  // Broad per-IP ceiling for the API; login has its own stricter limiter (see auth).
  await app.register(rateLimit, {
    global: true,
    max: app.clovolio.config.rateLimitPerMinute,
    timeWindow: '1 minute',
    allowList: (req) => !isApiRoute(req),
    errorResponseBuilder: (_req, ctx) =>
      new AppError(
        ctx.statusCode,
        'rate_limited',
        'Too many requests. Wait a moment and try again.',
      ),
  });

  // CSRF: SameSite=Lax cookie + a custom header on every mutating API request.
  app.addHook('onRequest', async (req) => {
    if (!MUTATING.has(req.method) || !isApiRoute(req)) return;
    if (!req.headers['x-requested-with']) {
      throw new AppError(403, 'csrf', 'Missing X-Requested-With header.');
    }
  });
}
