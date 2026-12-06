/**
 * Test helper: a fresh, migrated database per call.
 * Uses TEST_DATABASE_URL (Postgres) when set, else a temp SQLite file.
 */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sql } from 'kysely';
import { type Db, connect } from './connect.ts';
import { type MigrationFolder, migrateToLatest } from './migrate.ts';
import { newId } from './ids.ts';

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
    const schema = `t_${newId().toLowerCase()}`;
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
