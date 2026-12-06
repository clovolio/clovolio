import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { ErrorBody } from '../../lib/schemas.ts';
import { requireOwner, userOf } from '../../plugins/guards.ts';
import { backupService, exportData } from './service.ts';

const BIG = 16 * 1024 * 1024;
const Summary = Type.Record(
  Type.String(),
  Type.Object({
    incoming: Type.Integer(),
    new: Type.Integer(),
    updated: Type.Integer(),
    kept: Type.Integer(),
  }),
);

export async function backupRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const svc = backupService(app);

  r.post(
    '/backup/export',
    {
      schema: {
        tags: ['backup'],
        body: Type.Object({
          encrypt: Type.Boolean(),
          passphrase: Type.Optional(Type.String({ maxLength: 1024 })),
        }),
        response: {
          200: Type.Object({ fileName: Type.String(), content: Type.String() }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      return svc.export(u.householdId, u.id, req.body);
    },
  );

  r.post(
    '/backup/validate',
    {
      bodyLimit: BIG,
      schema: {
        tags: ['backup'],
        body: Type.Object({
          content: Type.String({ maxLength: BIG }),
          passphrase: Type.Optional(Type.String({ maxLength: 1024 })),
        }),
        response: {
          200: Type.Object({
            encrypted: Type.Boolean(),
            appVersion: Type.String(),
            exportedAt: Type.String(),
            baseCurrency: Type.String(),
            counts: Type.Record(Type.String(), Type.Integer()),
            summary: Summary,
          }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => svc.validate(userOf(req).householdId, req.body.content, req.body.passphrase),
  );

  r.post(
    '/backup/restore',
    {
      bodyLimit: BIG,
      schema: {
        tags: ['backup'],
        body: Type.Object({
          content: Type.String({ maxLength: BIG }),
          passphrase: Type.Optional(Type.String({ maxLength: 1024 })),
          mode: Type.Enum(['merge', 'replace']),
        }),
        response: {
          200: Type.Object({ ok: Type.Literal(true), mode: Type.Enum(['merge', 'replace']) }),
          400: ErrorBody,
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const u = userOf(req);
      return svc.restore(u.householdId, u.id, req.body.content, req.body.mode, req.body.passphrase);
    },
  );

  r.get(
    '/backup/info',
    {
      schema: {
        tags: ['backup'],
        response: {
          200: Type.Object({
            /** Rows per table that a backup would hold. */
            counts: Type.Record(Type.String(), Type.Integer()),
            /** Saved months of history. */
            months: Type.Integer(),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const data = await exportData(app.clovolio.db, userOf(req).householdId);
      const counts = Object.fromEntries(
        Object.entries(data).map(([t, rows]) => [t, (rows as unknown[]).length]),
      );
      const months = (data.checkins as { status?: string }[]).filter(
        (c) => c.status === 'saved',
      ).length;
      return { counts, months };
    },
  );

  r.get(
    '/export.xlsx',
    { schema: { tags: ['backup'] }, preValidation: requireOwner },
    async (req, reply) => {
      const buf = await svc.xlsx(userOf(req).householdId);
      const date = new Date().toISOString().slice(0, 10);
      return reply
        .header('content-type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
        .header('content-disposition', `attachment; filename="clovolio-${date}.xlsx"`)
        .send(buf);
    },
  );
}
