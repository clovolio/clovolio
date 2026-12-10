import cookie from '@fastify/cookie';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { isHttps } from '../config.ts';
import { hashToken, newToken } from '../lib/tokens.ts';
import { newId, nowIso } from '@clovolio/db';
import { isApiRoute } from './security.ts';

export const SESSION_COOKIE = 'clovolio_session';
export const SHORT_SESSION_MS = 12 * 60 * 60 * 1000;
export const LONG_SESSION_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * "Known device": a signed user id, set on every successful login and sent only to the login
 * route. It lets that browser past the per-email lockout and grants nothing else.
 */
export const DEVICE_COOKIE = 'clovolio_device';
const DEVICE_MAX_AGE_S = 365 * 24 * 60 * 60;
const DEVICE_PATH = '/api/v1/auth/login';

export async function sessionPlugin(app: FastifyInstance): Promise<void> {
  await app.register(cookie, { secret: app.clovolio.config.sessionSecret, hook: 'onRequest' });
  app.decorateRequest('user', null);
  app.decorateRequest('sessionId', null);

  app.addHook('onRequest', async (req) => {
    if (!isApiRoute(req)) return;
    const raw = req.cookies[SESSION_COOKIE];
    if (!raw) return;
    const unsigned = req.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) return;
    const { db, clock } = app.clovolio;
    const row = await db
      .selectFrom('sessions')
      .innerJoin('users', 'users.id', 'sessions.user_id')
      .select([
        'sessions.id as session_id',
        'sessions.expires_at',
        'users.id',
        'users.household_id',
        'users.name',
        'users.email',
        'users.role',
        'users.language',
      ])
      .where('sessions.token_hash', '=', hashToken(unsigned.value))
      .executeTakeFirst();
    if (!row || row.expires_at <= clock.now().toISOString()) return;
    app.clovolio.prices.markActivity();
    req.sessionId = row.session_id;
    req.user = {
      id: row.id,
      householdId: row.household_id,
      name: row.name,
      email: row.email,
      role: row.role,
      language: row.language,
    };
  });
}

/** Create a session row and set the cookie. Old sessions of the user stay unless rotated. */
export async function startSession(
  app: FastifyInstance,
  reply: FastifyReply,
  userId: string,
  opts: { remember: boolean; userAgent?: string | undefined },
): Promise<void> {
  const { db, clock, config } = app.clovolio;
  const token = newToken();
  const ttl = opts.remember ? LONG_SESSION_MS : SHORT_SESSION_MS;
  await db
    .insertInto('sessions')
    .values({
      id: newId(),
      user_id: userId,
      token_hash: hashToken(token),
      expires_at: new Date(clock.now().getTime() + ttl).toISOString(),
      user_agent: opts.userAgent?.slice(0, 300) ?? null,
      created_at: nowIso(),
    })
    .execute();
  reply.setCookie(SESSION_COOKIE, token, {
    path: '/',
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(config),
    signed: true,
    ...(opts.remember ? { maxAge: ttl / 1000 } : {}),
  });
  reply.setCookie(DEVICE_COOKIE, userId, {
    path: DEVICE_PATH,
    httpOnly: true,
    sameSite: 'lax',
    secure: isHttps(config),
    signed: true,
    maxAge: DEVICE_MAX_AGE_S,
  });
}

/** The user id of a valid "known device" cookie, or null (missing, unsigned or tampered). */
export function knownDeviceUserId(req: FastifyRequest): string | null {
  const raw = req.cookies[DEVICE_COOKIE];
  if (!raw) return null;
  const unsigned = req.unsignCookie(raw);
  return unsigned.valid && unsigned.value ? unsigned.value : null;
}

export function clearSessionCookie(reply: FastifyReply): void {
  reply.clearCookie(SESSION_COOKIE, { path: '/' });
}
