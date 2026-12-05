import { afterEach, describe, expect, it } from 'vitest';
import { Type } from 'typebox';
import { requireAuth } from '../src/index.ts';
import { type TestApp, client, makeApp, setupOwner } from './helpers.ts';

let t: TestApp | undefined;
afterEach(async () => t?.close());

describe('buildApp extension points', () => {
  it('mounts downstream plugins, features, platform sources and migrations', async () => {
    t = await makeApp({
      features: { billing: true },
      platformSources: [{ id: 'wallet_address', label: 'Wallet address' }],
      migrationFolders: [
        {
          namespace: 'cloud',
          migrations: {
            '0001_cloud': {
              up: async (db) => {
                await db.schema
                  .createTable('cloud_things')
                  .addColumn('id', 'text', (c) => c.primaryKey())
                  .execute();
              },
            },
          },
        },
      ],
      plugins: [
        async (app) => {
          app.get(
            '/cloud/ping',
            {
              schema: {
                response: { 200: Type.Object({ pong: Type.Boolean(), base: Type.String() }) },
              },
              preHandler: requireAuth,
            },
            async (req) => {
              const h = await app.clovolio.db
                .selectFrom('households')
                .select('base_currency')
                .where('id', '=', req.user!.householdId)
                .executeTakeFirstOrThrow();
              return { pong: true, base: h.base_currency };
            },
          );
        },
      ],
    });
    const anon = client(t.app);
    const cfg = (await anon('GET', '/config')).json();
    expect(cfg.features.billing).toBe(true);
    expect(cfg.platformSources.map((s: { id: string }) => s.id)).toContain('wallet_address');
    expect((await anon('GET', '/cloud/ping')).statusCode).toBe(401);
    const { api } = await setupOwner(t.app);
    expect((await api('GET', '/cloud/ping')).json()).toEqual({ pong: true, base: 'IDR' });
    expect(
      (
        await api('POST', '/platforms', {
          name: 'Ledger',
          kind: 'wallet',
          source: 'wallet_address',
        })
      ).statusCode,
    ).toBe(201);
  });

  it('serves OpenAPI docs only when enabled', async () => {
    t = await makeApp();
    expect((await t.app.inject({ method: 'GET', url: '/api/docs/json' })).statusCode).toBe(404);
    await t.close();
    t = await makeApp({}, { ENABLE_FEATURE_API_DOCS: 'true' });
    const spec = (await t.app.inject({ method: 'GET', url: '/api/docs/json' })).json();
    expect(spec.openapi).toMatch(/^3\./);
    expect(Object.keys(spec.paths)).toEqual(
      expect.arrayContaining(['/api/v1/goals', '/api/v1/checkins/{month}/draft']),
    );
  });
});
