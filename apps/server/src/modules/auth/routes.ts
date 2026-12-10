import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { Email, ErrorBody, Language, Name, Ok, Role } from '../../lib/schemas.ts';
import { nowIso } from '@clovolio/db';
import { requireAuth, userOf } from '../../plugins/guards.ts';
import { clearSessionCookie, knownDeviceUserId, startSession } from '../../plugins/session.ts';
import * as repo from './repo.ts';
import { authService } from './service.ts';
import { totpService } from './totp.ts';

export const MeBody = Type.Object({
  user: Type.Object({
    id: Type.String(),
    name: Type.String(),
    email: Type.String(),
    role: Role,
    language: Language,
  }),
  household: Type.Object({ id: Type.String(), name: Type.String(), baseCurrency: Type.String() }),
});

export async function meOf(app: FastifyInstance, userId: string) {
  const u = await repo.findUserById(app.clovolio.db, userId);
  const h = await repo.findHousehold(app.clovolio.db, u!.household_id);
  return {
    user: {
      id: u!.id,
      name: u!.name,
      email: u!.email,
      role: u!.role,
      language: u!.language as 'en' | 'id',
    },
    household: { id: h.id, name: h.name, baseCurrency: h.base_currency },
  };
}

export async function authRoutes(app: FastifyInstance): Promise<void> {
  const svc = authService(app);
  const totp = totpService(app);
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const Code = Type.String({ minLength: 6, maxLength: 20 });

  r.post(
    '/auth/login',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({
          email: Email,
          password: Type.String({ minLength: 1, maxLength: 1024 }),
          remember: Type.Optional(Type.Boolean()),
        }),
        response: {
          200: Type.Union([
            MeBody,
            // Two-step login is on: send the code with this ticket to POST /auth/totp.
            Type.Object({ totpRequired: Type.Literal(true), ticket: Type.String() }),
          ]),
          401: ErrorBody,
          429: ErrorBody,
        },
      },
    },
    async (req, reply) => {
      const body = req.body;
      const user = await svc.login(body.email, body.password, req.ip, knownDeviceUserId(req));
      if (user.totp_secret_enc)
        return { totpRequired: true as const, ticket: await totp.ticket(user.id, !!body.remember) };
      await svc.completeLogin(user, req.ip);
      if (req.sessionId) await repo.deleteSession(app.clovolio.db, req.sessionId);
      await startSession(app, reply, user.id, {
        remember: !!body.remember,
        userAgent: req.headers['user-agent'],
      });
      return meOf(app, user.id);
    },
  );

  r.post(
    '/auth/totp',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({ ticket: Type.String({ minLength: 20, maxLength: 128 }), code: Code }),
        response: { 200: MeBody, 400: ErrorBody, 401: ErrorBody, 429: ErrorBody },
      },
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    },
    async (req, reply) => {
      const { userId, remember } = await totp.secondStep(req.body.ticket, req.body.code);
      const user = (await repo.findUserById(app.clovolio.db, userId))!;
      await svc.completeLogin(user, req.ip);
      if (req.sessionId) await repo.deleteSession(app.clovolio.db, req.sessionId);
      await startSession(app, reply, userId, { remember, userAgent: req.headers['user-agent'] });
      return meOf(app, userId);
    },
  );

  r.get(
    '/auth/totp/setup',
    {
      schema: {
        tags: ['auth'],
        response: {
          200: Type.Object({ enabled: Type.Boolean(), recoveryCodesLeft: Type.Integer() }),
        },
      },
      preParsing: requireAuth,
    },
    async (req) => totp.status(userOf(req).id),
  );

  r.post(
    '/auth/totp/setup',
    {
      schema: {
        tags: ['auth'],
        response: {
          200: Type.Object({ secret: Type.String(), uri: Type.String(), qr: Type.String() }),
          400: ErrorBody,
        },
      },
      preParsing: requireAuth,
    },
    async (req) => totp.start(userOf(req).id),
  );

  r.post(
    '/auth/totp/confirm',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({ code: Code }),
        response: {
          200: Type.Object({ recoveryCodes: Type.Array(Type.String()) }),
          400: ErrorBody,
        },
      },
      preParsing: requireAuth,
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    },
    async (req, reply) => {
      const u = userOf(req);
      const recoveryCodes = await totp.confirm(u.id, req.body.code);
      // Sessions were rotated; keep this browser logged in with a fresh one.
      await startSession(app, reply, u.id, {
        remember: false,
        userAgent: req.headers['user-agent'],
      });
      return { recoveryCodes };
    },
  );

  r.delete(
    '/auth/totp/setup',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({ password: Type.String({ minLength: 1, maxLength: 1024 }) }),
        response: { 200: Ok, 400: ErrorBody },
      },
      preParsing: requireAuth,
    },
    async (req, reply) => {
      const u = userOf(req);
      await totp.disable(u.id, req.body.password);
      await startSession(app, reply, u.id, {
        remember: false,
        userAgent: req.headers['user-agent'],
      });
      return { ok: true as const };
    },
  );

  r.post(
    '/auth/logout',
    { schema: { tags: ['auth'], response: { 200: Ok } } },
    async (req, reply) => {
      if (req.sessionId) await repo.deleteSession(app.clovolio.db, req.sessionId);
      clearSessionCookie(reply);
      return { ok: true as const };
    },
  );

  r.get(
    '/auth/me',
    {
      schema: { tags: ['auth'], response: { 200: MeBody, 401: ErrorBody } },
      preParsing: requireAuth,
    },
    async (req) => meOf(app, userOf(req).id),
  );

  r.patch(
    '/auth/me',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({ name: Type.Optional(Name), language: Type.Optional(Language) }),
        response: { 200: MeBody, 401: ErrorBody },
      },
      preParsing: requireAuth,
    },
    async (req) => {
      const u = userOf(req);
      const patch = {
        updated_at: nowIso(),
        ...(req.body.name !== undefined ? { name: req.body.name.trim() } : {}),
        ...(req.body.language !== undefined ? { language: req.body.language } : {}),
      };
      await app.clovolio.db.updateTable('users').set(patch).where('id', '=', u.id).execute();
      return meOf(app, u.id);
    },
  );

  r.post(
    '/auth/password',
    {
      schema: {
        tags: ['auth'],
        body: Type.Object({
          currentPassword: Type.String({ minLength: 1, maxLength: 1024 }),
          newPassword: Type.String({ minLength: 1, maxLength: 1024 }),
        }),
        response: { 200: Ok, 400: ErrorBody },
      },
      preParsing: requireAuth,
    },
    async (req, reply) => {
      const body = req.body;
      const user = await svc.changePassword(userOf(req).id, body.currentPassword, body.newPassword);
      await startSession(app, reply, user.id, {
        remember: false,
        userAgent: req.headers['user-agent'],
      });
      return { ok: true as const };
    },
  );
}
