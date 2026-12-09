import { afterEach, describe, expect, it } from 'vitest';
import { type Kysely, sql } from 'kysely';
import { migrateToLatest, newId, nowIso, parseDatabaseUrl } from '../src/index.ts';
import { type TestDb, createTestDb } from '../src/testing.ts';

let t: TestDb | undefined;
afterEach(async () => {
  await t?.close();
  t = undefined;
});

const TABLES = [
  'households',
  'users',
  'recovery_codes',
  'sessions',
  'invites',
  'platforms',
  'holdings',
  'checkins',
  'checkin_values',
  'checkin_rates',
  'checkin_moves',
  'goals',
  'goal_classes',
  'goal_history',
  'goal_plans',
  'notes',
  'life_events',
  'assets',
  'asset_values',
  'buys',
  'display_currencies',
  'household_settings',
  'import_profiles',
  'price_cache',
  'push_subscriptions',
  'audit_log',
  'kv',
];

async function columns(db: Kysely<unknown>, dialect: string, table: string): Promise<string[]> {
  if (dialect === 'sqlite') {
    const r = await sql<{ name: string }>`select name from pragma_table_info(${table})`.execute(db);
    return r.rows.map((x) => x.name);
  }
  const r = await sql<{
    column_name: string;
  }>`select column_name from information_schema.columns where table_name = ${table} and table_schema = current_schema()`.execute(
    db,
  );
  return r.rows.map((x) => x.column_name);
}

describe('migrations', () => {
  it('create every core table, and domain tables carry the common columns', async () => {
    t = await createTestDb();
    for (const table of TABLES) {
      const cols = await columns(t.db as Kysely<unknown>, t.dialect, table);
      expect(cols.length, table).toBeGreaterThan(0);
    }
    const nonDomain = new Set([
      'households',
      'recovery_codes',
      'sessions',
      'price_cache',
      'push_subscriptions',
      'audit_log',
      'kv',
    ]);
    for (const table of TABLES.filter((x) => !nonDomain.has(x))) {
      const cols = await columns(t.db as Kysely<unknown>, t.dialect, table);
      expect(cols, table).toEqual(
        expect.arrayContaining(['household_id', 'created_at', 'updated_at', 'version']),
      );
    }
  });

  it('are idempotent and run extra namespaced folders', async () => {
    t = await createTestDb();
    const again = await migrateToLatest(t.db);
    expect(again[0]!.results).toEqual([]);
    const extra = await migrateToLatest(t.db, [
      {
        namespace: 'hello',
        migrations: {
          '0001_hello': {
            up: async (db) => {
              await db.schema
                .createTable('hello_things')
                .addColumn('id', 'text', (c) => c.primaryKey())
                .execute();
            },
          },
        },
      },
    ]);
    expect(extra[1]!.results.map((r) => r.status)).toEqual(['Success']);
    await expect(migrateToLatest(t.db, [{ namespace: 'core', migrations: {} }])).rejects.toThrow(
      /namespace/,
    );
  });

  it('enforce one check-in per household and month, and default version to 1', async () => {
    t = await createTestDb();
    const now = nowIso();
    const hh = newId();
    await t.db
      .insertInto('households')
      .values({ id: hh, name: 'Home', base_currency: 'IDR', created_at: now, updated_at: now })
      .execute();
    const row = {
      household_id: hh,
      month: '2026-12',
      note: null,
      status: 'draft' as const,
      origin: 'live' as const,
      saved_at: null,
      created_at: now,
      updated_at: now,
    };
    await t.db
      .insertInto('checkins')
      .values({ id: newId(), ...row })
      .execute();
    await expect(
      t.db
        .insertInto('checkins')
        .values({ id: newId(), ...row })
        .execute(),
    ).rejects.toThrow();
    const c = await t.db.selectFrom('checkins').select('version').executeTakeFirstOrThrow();
    expect(c.version).toBe(1);
  });
});

describe('parseDatabaseUrl', () => {
  it('reads SQLite and Postgres URLs', () => {
    expect(parseDatabaseUrl('file:/data/clovolio.db')).toEqual({
      dialect: 'sqlite',
      path: '/data/clovolio.db',
    });
    expect(parseDatabaseUrl('postgres://u:p@h:5432/db').dialect).toBe('postgres');
    expect(() => parseDatabaseUrl('mysql://x')).toThrow();
    expect(() => parseDatabaseUrl('file:')).toThrow();
  });
});
