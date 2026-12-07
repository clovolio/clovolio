import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { newId, nowIso } from '@clovolio/db';
import { notFound } from '../../lib/errors.ts';
import { ErrorBody, IdParams, Name, Ok, PositiveDecimal } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { type Rows, importService, parseUpload } from './service.ts';

const CellT = Type.Union([Type.String({ maxLength: 1000 }), Type.Number(), Type.Null()]);
const RowsT = Type.Array(Type.Array(CellT, { maxItems: 500 }), { maxItems: 100_000 });
const Col = Type.Optional(Type.Integer({ minimum: 0, maximum: 499 }));
export const MappingT = Type.Object({
  layout: Type.Enum(['long', 'wide']),
  headerRow: Type.Integer({ minimum: 0, maximum: 1000 }),
  locale: Type.Enum(['en', 'id']),
  columns: Type.Object({
    month: Col,
    platform: Col,
    holding: Col,
    amount: Col,
    unit: Col,
    assetClass: Col,
    note: Col,
  }),
  defaults: Type.Object({
    unit: Type.Optional(Type.String({ maxLength: 16 })),
    platform: Type.Optional(Type.String({ maxLength: 120 })),
  }),
});
const Profile = Type.Object({
  id: Type.String(),
  name: Type.String(),
  layout: Type.Enum(['long', 'wide']),
  mapping: MappingT,
  version: Type.Integer(),
});

/** Import routes take larger bodies: a 10 MB file is about 13.4 MB as base64. */
const BIG = 16 * 1024 * 1024;

export async function importRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const svc = importService(app);
  const { db } = app.clovolio;

  r.post(
    '/import/parse',
    {
      bodyLimit: BIG,
      schema: {
        tags: ['import'],
        body: Type.Union([
          Type.Object({ kind: Type.Literal('xlsx'), data: Type.String({ maxLength: BIG }) }),
          Type.Object({ kind: Type.Literal('text'), text: Type.String({ maxLength: BIG }) }),
        ]),
        response: {
          200: Type.Object({
            sheets: Type.Array(Type.Object({ name: Type.String(), rows: RowsT })),
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => parseUpload(req.body),
  );

  r.post(
    '/import/preview',
    {
      bodyLimit: BIG,
      schema: {
        tags: ['import'],
        body: Type.Object({ rows: RowsT, mapping: MappingT }),
        response: {
          200: Type.Object({
            baseCurrency: Type.String(),
            coinHistory: Type.Boolean(),
            months: Type.Array(
              Type.Object({
                month: Type.String(),
                values: Type.Integer(),
                note: Type.Union([Type.String(), Type.Null()]),
                total: Type.Union([Type.String(), Type.Null()]),
                future: Type.Boolean(),
                existing: Type.Union([Type.Enum(['draft', 'saved']), Type.Null()]),
                rateUnits: Type.Array(Type.String()),
                /** That month's rates from history, "1 UNIT = n BASE"; null where none was found. */
                rates: Type.Array(
                  Type.Object({
                    unit: Type.String(),
                    value: Type.Union([Type.String(), Type.Null()]),
                  }),
                ),
              }),
            ),
            platforms: Type.Array(
              Type.Object({
                name: Type.String(),
                exists: Type.Boolean(),
                holdings: Type.Array(
                  Type.Object({
                    name: Type.String(),
                    unit: Type.String(),
                    assetClass: Type.String(),
                    exists: Type.Boolean(),
                  }),
                ),
              }),
            ),
            errors: Type.Array(
              Type.Object({ row: Type.Integer(), reason: Type.String(), value: Type.String() }),
            ),
            rowsRead: Type.Integer(),
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.preview(userOf(req).householdId, req.body.rows as Rows, req.body.mapping),
  );

  r.post(
    '/import/commit',
    {
      bodyLimit: BIG,
      schema: {
        tags: ['import'],
        body: Type.Object({
          rows: RowsT,
          mapping: MappingT,
          overwrite: Type.Optional(Type.Boolean()),
          /** Typed rates per month ("YYYY-MM" → unit → "1 UNIT = n BASE"); they win over history. */
          rates: Type.Optional(
            Type.Record(
              Type.String({ pattern: '^\\d{4}-\\d{2}$' }),
              Type.Record(Type.String({ maxLength: 16 }), PositiveDecimal, { maxProperties: 50 }),
              { maxProperties: 600 },
            ),
          ),
        }),
        response: {
          200: Type.Object({
            imported: Type.Array(Type.String()),
            skipped: Type.Array(Type.String()),
            platformsCreated: Type.Integer(),
            holdingsCreated: Type.Integer(),
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) =>
      svc.commit(userOf(req).householdId, req.body.rows as Rows, req.body.mapping, {
        overwrite: !!req.body.overwrite,
        rates: req.body.rates ?? {},
      }),
  );

  r.get(
    '/import/profiles',
    {
      schema: { tags: ['import'], response: { 200: Type.Object({ items: Type.Array(Profile) }) } },
      preValidation: requireOwner,
    },
    async (req) => {
      const rows = await db
        .selectFrom('import_profiles')
        .selectAll()
        .where('household_id', '=', userOf(req).householdId)
        .orderBy('name')
        .execute();
      return {
        items: rows.map((p) => ({
          id: p.id,
          name: p.name,
          layout: p.layout,
          mapping: JSON.parse(p.mapping),
          version: p.version,
        })),
      };
    },
  );

  r.post(
    '/import/profiles',
    {
      schema: {
        tags: ['import'],
        body: Type.Object({ name: Name, mapping: MappingT }),
        response: { 201: Type.Object({ id: Type.String() }) },
      },
      preValidation: requireOwner,
    },
    async (req, reply) => {
      const now = nowIso();
      const id = newId();
      await db
        .insertInto('import_profiles')
        .values({
          id,
          household_id: userOf(req).householdId,
          name: req.body.name.trim(),
          layout: req.body.mapping.layout,
          mapping: JSON.stringify(req.body.mapping),
          created_at: now,
          updated_at: now,
        })
        .execute();
      return reply.status(201).send({ id });
    },
  );

  r.delete(
    '/import/profiles/:id',
    {
      schema: { tags: ['import'], params: IdParams, response: { 200: Ok, 404: ErrorBody } },
      preValidation: requireOwner,
    },
    async (req) => {
      const res = await db
        .deleteFrom('import_profiles')
        .where('household_id', '=', userOf(req).householdId)
        .where('id', '=', req.params.id)
        .executeTakeFirst();
      if (Number(res.numDeletedRows) !== 1) throw notFound('Import profile');
      return { ok: true as const };
    },
  );
}
