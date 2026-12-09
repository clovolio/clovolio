/**
 * Test helper: a fresh, migrated database per call.
 * Uses TEST_DATABASE_URL (Postgres) when set, else a temp SQLite file.
 *
 * On Postgres every test gets its own schema on one shared server, and test files run in parallel.
 * Migrations read the table list of every schema, so dropping a schema while another file migrates
 * makes that file fail. Schemas therefore stay until the run ends: the global setup
 * (`setupTestRun`) names this run, and its teardown drops only this run's schemas.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { type Db, connect } from './connect.ts';
import { type MigrationFolder, migrateToLatest } from './migrate.ts';
import { newId } from './ids.ts';

const RUN_ENV = 'CLOVOLIO_TEST_RUN';

/**
 * Vitest global setup for Postgres runs: names the run (workers inherit it through the
 * environment) and returns a teardown that drops this run's schemas, leaving other runs alone.
 */
export async function setupTestRun(): Promise<() => Promise<void>> {
  const pgUrl = process.env.TEST_DATABASE_URL;
  if (!pgUrl) return async () => {};
  const run = newId().slice(-8).toLowerCase();
  process.env[RUN_ENV] = run;
  return async () => {
    const admin = connect(pgUrl);
    try {
      const { rows } = await sql<{ name: string }>`
        select nspname as name from pg_namespace where starts_with(nspname, ${`t_${run}_`})
      `.execute(admin.db);
      for (const r of rows) await sql`drop schema ${sql.id(r.name)} cascade`.execute(admin.db);
    } finally {
      await admin.close();
    }
  };
}

export interface TestDb extends Db {
  url: string;
  searchPath?: string;
}

/** `migrate: false` gives an empty database (upgrade-path tests migrate it themselves). */
export async function createTestDb(
  extra: readonly MigrationFolder[] = [],
  opts: { migrate?: boolean } = {},
): Promise<TestDb> {
  const migrate = opts.migrate ?? true;
  const pgUrl = process.env.TEST_DATABASE_URL;
  if (pgUrl) {
    const run = process.env[RUN_ENV];
    const schema = `t_${run ? `${run}_` : ''}${newId().toLowerCase()}`;
    const admin = connect(pgUrl);
    await sql`create schema ${sql.id(schema)}`.execute(admin.db);
    await admin.close();
    const conn = connect(pgUrl, { searchPath: schema });
    if (migrate) await migrateToLatest(conn.db, extra);
    const url = new URL(pgUrl);
    url.searchParams.set('options', `-c search_path=${schema}`);
    return {
      ...conn,
      // The URL carries the schema, so code that connects by URL (the CLI) uses it too.
      url: url.toString(),
      searchPath: schema,
      close: async () => {
        await conn.close();
        // Inside a named run the teardown drops the schema once every file is done.
        if (run) return;
        const a = connect(pgUrl);
        await sql`drop schema ${sql.id(schema)} cascade`.execute(a.db);
        await a.close();
      },
    };
  }
  const dir = mkdtempSync(join(tmpdir(), 'clovolio-test-'));
  const url = `file:${join(dir, 'test.db')}`;
  const conn = connect(url);
  if (migrate) await migrateToLatest(conn.db, extra);
  return {
    ...conn,
    url,
    close: async () => {
      await conn.close();
      rmSync(dir, { recursive: true, force: true });
    },
  };
}
