import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { Email, ErrorBody, IdParams, Language, Name, Ok, Role } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { startSession } from '../../plugins/session.ts';
import { MeBody, meOf } from '../auth/routes.ts';
import { putSetting, viewerSettings } from '../settings/repo.ts';
import { userService } from './service.ts';

const Viewers = Type.Object({
  amounts: Type.Boolean(),
  notes: Type.Boolean(),
  alerts: Type.Boolean(),
});
const TokenParams = Type.Object({ token: Type.String({ minLength: 20, maxLength: 128 }) });

export async function userRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const svc = userService(app);

  r.get(
    '/users',
    {
      schema: {
        tags: ['users'],
        response: {
          200: Type.Object({
            members: Type.Array(
              Type.Object({
                id: Type.String(),
                name: Type.String(),
                email: Type.String(),
                role: Role,
                lastLoginAt: Type.Union([Type.String(), Type.Null()]),
              }),
            ),
            invites: Type.Array(
              Type.Object({
                id: Type.String(),
                email: Type.String(),
                role: Role,
                expiresAt: Type.String(),
              }),
            ),
            emailEnabled: Type.Boolean(),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.list(userOf(req).householdId),
  );

  r.post(
    '/users',
    {
      schema: {
        tags: ['users'],
        body: Type.Object({ email: Email, role: Type.Optional(Role) }),
        response: {
          201: Type.Object({
            id: Type.String(),
            emailSent: Type.Boolean(),
            link: Type.Union([Type.String(), Type.Null()]),
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
      config: { rateLimit: { max: 20, timeWindow: '1 hour' } },
    },
    async (req, reply) => {
      const res = await svc.invite(userOf(req), {
        email: req.body.email,
        role: req.body.role ?? 'viewer',
      });
      return reply.code(201).send(res);
    },
  );

  r.patch(
    '/users/:id',
    {
      schema: {
        tags: ['users'],
        params: IdParams,
        body: Type.Object({ role: Role }),
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.setRole(userOf(req), req.params.id, req.body.role);
      return { ok: true as const };
    },
  );

  r.delete(
    '/users/:id',
    {
      schema: {
        tags: ['users'],
        params: IdParams,
        response: { 200: Ok, 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.remove(userOf(req), req.params.id);
      return { ok: true as const };
    },
  );

  r.delete(
    '/invites/:id',
    {
      schema: { tags: ['users'], params: IdParams, response: { 200: Ok, 404: ErrorBody } },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.revokeInvite(userOf(req), req.params.id);
      return { ok: true as const };
    },
  );

  r.get(
    '/invites/:token',
    {
      schema: {
        tags: ['users'],
        params: TokenParams,
        response: {
          200: Type.Object({ email: Type.String(), role: Role, serverName: Type.String() }),
          404: ErrorBody,
        },
      },
      config: { rateLimit: { max: 30, timeWindow: '15 minutes' } },
    },
    async (req) => svc.peek(req.params.token),
  );

  r.post(
    '/invites/:token/accept',
    {
      schema: {
        tags: ['users'],
        params: TokenParams,
        body: Type.Object({
          name: Name,
          password: Type.String({ minLength: 1, maxLength: 1024 }),
          language: Language,
        }),
        response: { 200: MeBody, 400: ErrorBody, 404: ErrorBody },
      },
      config: { rateLimit: { max: 10, timeWindow: '15 minutes' } },
    },
    async (req, reply) => {
      const userId = await svc.accept(req.params.token, req.body);
      await startSession(app, reply, userId, {
        remember: false,
        userAgent: req.headers['user-agent'],
      });
      return meOf(app, userId);
    },
  );

  r.get(
    '/household/viewers',
    {
      schema: { tags: ['users'], response: { 200: Viewers } },
      preValidation: requireOwner,
    },
    async (req) => viewerSettings(app.clovolio.db, userOf(req).householdId),
  );

  r.put(
    '/household/viewers',
    {
      schema: { tags: ['users'], body: Viewers, response: { 200: Viewers } },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      await putSetting(app.clovolio.db, u.householdId, 'viewers', req.body);
      await app.clovolio.audit({
        householdId: u.householdId,
        userId: u.id,
        action: 'viewers.update',
        meta: req.body,
      });
      return viewerSettings(app.clovolio.db, u.householdId);
    },
  );
}
