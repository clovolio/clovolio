import type { FastifyInstance } from 'fastify';
import type { TypeBoxTypeProvider } from '@fastify/type-provider-typebox';
import { Type } from 'typebox';
import { sql } from 'kysely';
import { nowIso } from '@clovolio/db';
import { badRequest, conflict } from '../../lib/errors.ts';
import { ErrorBody, FiatT, Name, Ok, UnitT, Version } from '../../lib/schemas.ts';
import { requireAuth, requireOwner, userOf } from '../../plugins/guards.ts';
import { findHousehold } from '../auth/repo.ts';
import { displayCurrencies, replaceDisplayCurrencies } from './repo.ts';

const Settings = Type.Object({
  serverName: Type.String(),
  baseCurrency: Type.String(),
  displayCurrencies: Type.Array(Type.String()),
  version: Type.Integer(),
});

export const MAX_DISPLAY_CURRENCIES = 4;

/** Household settings (doc 01 §7.10). Changing the base never rewrites history (USD pivot). */
export async function settingsRoutes(app: FastifyInstance): Promise<void> {
  const r = app.withTypeProvider<TypeBoxTypeProvider>();
  const { db } = app.clovolio;

  async function view(householdId: string) {
    const hh = await findHousehold(db, householdId);
    return {
      serverName: hh.name,
      baseCurrency: hh.base_currency,
      displayCurrencies: await displayCurrencies(db, householdId),
      version: hh.version,
    };
  }

  r.get(
    '/settings',
    { schema: { tags: ['settings'], response: { 200: Settings } }, preValidation: requireAuth },
    async (req) => view(userOf(req).householdId),
  );

  r.patch(
    '/settings',
    {
      schema: {
        tags: ['settings'],
        body: Type.Object({
          version: Version,
          serverName: Type.Optional(Name),
          baseCurrency: Type.Optional(FiatT),
        }),
        response: { 200: Settings, 409: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const res = await db
        .updateTable('households')
        .set({
          updated_at: nowIso(),
          version: req.body.version + 1,
          ...(req.body.serverName ? { name: req.body.serverName.trim() } : {}),
          ...(req.body.baseCurrency ? { base_currency: req.body.baseCurrency } : {}),
        })
        .where('id', '=', hh)
        .where('version', '=', req.body.version)
        .executeTakeFirst();
      if (Number(res.numUpdatedRows) !== 1) throw conflict();
      if (req.body.baseCurrency) {
        // The new base cannot also be a display currency.
        const d = (await displayCurrencies(db, hh)).filter((c) => c !== req.body.baseCurrency);
        await replaceDisplayCurrencies(db, hh, d);
        await app.clovolio.prices.refreshFiat().catch(() => 'failed');
      }
      return view(hh);
    },
  );

  r.get(
    '/display-currencies',
    {
      schema: {
        tags: ['settings'],
        response: { 200: Type.Object({ codes: Type.Array(Type.String()) }) },
      },
      preValidation: requireAuth,
    },
    async (req) => ({ codes: await displayCurrencies(db, userOf(req).householdId) }),
  );

  r.put(
    '/display-currencies',
    {
      schema: {
        tags: ['settings'],
        body: Type.Object({
          codes: Type.Array(UnitT, { maxItems: MAX_DISPLAY_CURRENCIES, uniqueItems: true }),
        }),
        response: { 200: Type.Object({ codes: Type.Array(Type.String()) }), 400: ErrorBody },
      },
      preValidation: requireOwner,
    },
    async (req) => {
      const hh = userOf(req).householdId;
      const base = (await findHousehold(db, hh)).base_currency;
      if (req.body.codes.includes(base))
        throw badRequest('base_not_display', 'The base currency is always shown.');
      await replaceDisplayCurrencies(db, hh, req.body.codes);
      // New currencies get a rate now (fiat refresh skips nothing it lacks).
      await app.clovolio.prices.refreshFiat().catch(() => 'failed');
      return { codes: req.body.codes };
    },
  );

  r.get(
    '/server-info',
    {
      schema: {
        tags: ['settings'],
        response: {
          200: Type.Object({
            version: Type.String(),
            latestRelease: Type.Union([Type.String(), Type.Null()]),
            database: Type.Enum(['sqlite', 'postgres']),
            users: Type.Integer(),
            smtp: Type.Boolean(),
            coingeckoKey: Type.Boolean(),
            fiatRates: Type.Boolean(),
            aiKey: Type.Boolean(),
            timeZone: Type.String(),
          }),
        },
      },
      preValidation: requireOwner,
    },
    async () => {
      const { config, dialect, prices } = app.clovolio;
      const users = await sql<{ n: string | number }>`select count(*) as n from users`.execute(db);
      return {
        version: config.version,
        // Release checks stay off until there is a public repository to ask.
        latestRelease: null,
        database: dialect,
        users: Number(users.rows[0]?.n ?? 0), // not money
        smtp: !!config.smtpUrl,
        coingeckoKey: prices.cryptoEnabled,
        fiatRates: config.fiatRatesProvider !== 'none',
        aiKey: !!config.aiApiKey,
        timeZone: config.tz,
      };
    },
  );

  const Notice = Type.Union([
    Type.Object({
      from: Type.String(),
      to: Type.String(),
      snapshot: Type.Union([Type.String(), Type.Null()]),
    }),
    Type.Null(),
  ]);

  r.get(
    '/server/upgrade-notice',
    {
      schema: { tags: ['settings'], response: { 200: Type.Object({ notice: Notice }) } },
      preValidation: requireOwner,
    },
    async () => {
      const row = await app.clovolio.db
        .selectFrom('kv')
        .select('value')
        .where('key', '=', 'upgrade.notice')
        .executeTakeFirst();
      return { notice: row ? JSON.parse(row.value) : null };
    },
  );

  r.delete(
    '/server/upgrade-notice',
    { schema: { tags: ['settings'], response: { 200: Ok } }, preValidation: requireOwner },
    async () => {
      await app.clovolio.db.deleteFrom('kv').where('key', '=', 'upgrade.notice').execute();
      return { ok: true as const };
    },
  );
}
