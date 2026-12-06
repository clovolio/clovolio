import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import {
  AssetClassT,
  Decimal,
  ErrorBody,
  IdParams,
  Name,
  UnitT,
  Version,
} from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { platformService } from './service.ts';

const Kind = Type.Enum(['bank', 'broker', 'exchange', 'wallet', 'personal']);

const Holding = Type.Object({
  id: Type.String(),
  platformId: Type.String(),
  name: Type.String(),
  assetClass: AssetClassT,
  unit: Type.String(),
  tag: Type.Union([Type.String(), Type.Null()]),
  status: Type.Union([Type.Literal('open'), Type.Literal('sold')]),
  createdMonth: Type.String(),
  version: Type.Integer(),
  amount: Type.Union([Decimal, Type.Null()]),
  baseValue: Type.Union([Decimal, Type.Null()]),
});

const Platform = Type.Object({
  id: Type.String(),
  name: Type.String(),
  kind: Kind,
  source: Type.String(),
  status: Type.Union([Type.Literal('open'), Type.Literal('closed')]),
  sort: Type.Integer(),
  version: Type.Integer(),
  holdings: Type.Array(Holding),
});

export const PlatformList = Type.Object({
  baseCurrency: Type.String(),
  latestMonth: Type.Union([Type.String(), Type.Null()]),
  items: Type.Array(Platform),
});

const Created = Type.Object({ id: Type.String() });

export async function platformRoutes(app: FastifyInstance): Promise<void> {
  const svc = platformService(app);
  const r = app.withTypeProvider<TypeBoxTypeProvider>();

  r.get(
    '/platforms',
    {
      schema: { tags: ['platforms'], response: { 200: PlatformList } },
      preValidation: requireOwner,
    },
    async (req) => svc.list(userOf(req).householdId),
  );

  r.post(
    '/platforms',
    {
      schema: {
        tags: ['platforms'],
        body: Type.Object({
          name: Name,
          kind: Kind,
          source: Type.Optional(Type.String({ maxLength: 40 })),
        }),
        response: { 201: Created, 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      return reply.status(201).send({ id: await svc.create(userOf(req).householdId, req.body) });
    },
  );

  r.patch(
    '/platforms/:id',
    {
      schema: {
        tags: ['platforms'],
        params: IdParams,
        body: Type.Object({
          version: Version,
          name: Type.Optional(Name),
          kind: Type.Optional(Kind),
          status: Type.Optional(Type.Union([Type.Literal('open'), Type.Literal('closed')])),
        }),
        response: { 200: Type.Object({ ok: Type.Literal(true) }), 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.update(userOf(req).householdId, req.params.id, req.body);
      return { ok: true as const };
    },
  );

  r.post(
    '/platforms/:id/holdings',
    {
      schema: {
        tags: ['holdings'],
        params: IdParams,
        body: Type.Object({
          name: Name,
          unit: UnitT,
          assetClass: Type.Optional(AssetClassT),
          tag: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
        }),
        response: { 201: Created, 400: ErrorBody, 404: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const id = await svc.addHolding(userOf(req).householdId, req.params.id, req.body);
      return reply.status(201).send({ id });
    },
  );

  r.patch(
    '/holdings/:id',
    {
      schema: {
        tags: ['holdings'],
        params: IdParams,
        body: Type.Object({
          version: Version,
          name: Type.Optional(Name),
          assetClass: Type.Optional(AssetClassT),
          status: Type.Optional(Type.Union([Type.Literal('open'), Type.Literal('sold')])),
          tag: Type.Optional(Type.Union([Type.String({ maxLength: 40 }), Type.Null()])),
        }),
        response: { 200: Type.Object({ ok: Type.Literal(true) }), 404: ErrorBody, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      await svc.updateHolding(userOf(req).householdId, req.params.id, req.body);
      return { ok: true as const };
    },
  );
}
