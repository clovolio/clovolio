import { type Kysely, PostgresAdapter, sql } from 'kysely';
import { type Migration, type MigrationResult, Migrator } from 'kysely/migration';
import { coreMigrations } from './migrations/index.ts';
import type { Database } from './types.ts';

/** A set of migrations from a downstream distribution. Never alters core tables (doc 06 §16). */
export interface MigrationFolder {
  /** Short lowercase name, used for the tracking table: kysely_migration_<namespace>. */
  namespace: string;
  migrations: Record<string, Migration>;
}

export interface MigrateResult {
  namespace: string;
  results: MigrationResult[];
}

async function run(
  db: Kysely<Database>,
  namespace: string,
  migrations: Record<string, Migration>,
  schema: string | undefined,
) {
  const suffix = namespace === 'core' ? '' : `_${namespace}`;
  const migrator = new Migrator({
    db,
    // On Postgres the tracking tables are schema-qualified: Kysely's existence check otherwise
    // finds same-named tables in other schemas and skips creating its own.
    ...(schema ? { migrationTableSchema: schema } : {}),
    provider: { getMigrations: async () => migrations },
    migrationTableName: `kysely_migration${suffix}`,
    migrationLockTableName: `kysely_migration_lock${suffix}`,
  });
  const { error, results } = await migrator.migrateToLatest();
  if (error) throw error instanceof Error ? error : new Error(String(error));
  return { namespace, results: results ?? [] };
}

/** Run core migrations, then each extra folder in order. Idempotent. */
export async function migrateToLatest(
  db: Kysely<Database>,
  extra: readonly MigrationFolder[] = [],
): Promise<MigrateResult[]> {
  const schema =
    db.getExecutor().adapter instanceof PostgresAdapter
      ? (await sql<{ s: string }>`select current_schema() as s`.execute(db)).rows[0]?.s
      : undefined;
  const out = [await run(db, 'core', coreMigrations, schema)];
  for (const f of extra) {
    if (!/^[a-z][a-z0-9_]*$/.test(f.namespace) || f.namespace === 'core') {
      throw new Error(`Invalid migration namespace: ${f.namespace}`);
    }
    out.push(await run(db, f.namespace, f.migrations, schema));
  }
  return out;
}

/** Core migrations up to and including `name` (tests start from a released schema). */
export async function migrateCoreTo(db: Kysely<Database>, name: string): Promise<void> {
  const schema =
    db.getExecutor().adapter instanceof PostgresAdapter
      ? (await sql<{ s: string }>`select current_schema() as s`.execute(db)).rows[0]?.s
      : undefined;
  const migrator = new Migrator({
    db,
    ...(schema ? { migrationTableSchema: schema } : {}),
    provider: { getMigrations: async () => coreMigrations },
    migrationTableName: 'kysely_migration',
    migrationLockTableName: 'kysely_migration_lock',
  });
  const { error } = await migrator.migrateTo(name);
  if (error) throw error instanceof Error ? error : new Error(String(error));
}

/** Core migrations not yet applied, and whether any were applied before (an existing install). */
export async function migrationStatus(
  db: Kysely<Database>,
): Promise<{ pending: string[]; applied: number }> {
  const schema =
    db.getExecutor().adapter instanceof PostgresAdapter
      ? (await sql<{ s: string }>`select current_schema() as s`.execute(db)).rows[0]?.s
      : undefined;
  const migrator = new Migrator({
    db,
    ...(schema ? { migrationTableSchema: schema } : {}),
    provider: { getMigrations: async () => coreMigrations },
    migrationTableName: 'kysely_migration',
    migrationLockTableName: 'kysely_migration_lock',
  });
  const list = await migrator.getMigrations();
  return {
    pending: list.filter((m) => !m.executedAt).map((m) => m.name),
    applied: list.filter((m) => m.executedAt).length,
  };
}
