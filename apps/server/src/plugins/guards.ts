import type { FastifyReply, FastifyRequest } from 'fastify';
import type { SessionUser } from '../context.ts';
import { forbidden, unauthorized } from '../lib/errors.ts';

/** preParsing (after the session and rate limit, before the body is read): any logged-in member. */
export async function requireAuth(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!req.user) throw unauthorized();
}

/** preParsing (before the body is read): owners only (all mutating routes unless noted). */
export async function requireOwner(req: FastifyRequest, _reply: FastifyReply): Promise<void> {
  if (!req.user) throw unauthorized();
  if (req.user.role !== 'owner') throw forbidden();
}

/** The logged-in user; only call after requireAuth/requireOwner. */
export function userOf(req: FastifyRequest): SessionUser {
  if (!req.user) throw unauthorized();
  return req.user;
}
