/**
 * Upgrades (doc 01 §8, doc 06 §12): migrations run on start. Before they change an existing
 * SQLite database, a copy is written next to it (the last 3 are kept). After a major upgrade
 * (or a minor one during 0.x) owners are asked to download a backup.
 */
import { mkdirSync, readdirSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { sql } from 'kysely';
import { type Db, migrationStatus, nowIso, parseDatabaseUrl } from '@clovolio/db';

const KEEP = 3;

/** Before migrating: copy an existing SQLite file when migrations are pending. Returns the path. */
export async function snapshotBeforeMigrate(
  db: Db,
  databaseUrl: string,
  version: string,
  log: (msg: string) => void,
): Promise<string | null> {
  const { pending, applied } = await migrationStatus(db.db);
  if (!pending.length || applied === 0) return null;
  const parsed = parseDatabaseUrl(databaseUrl);
  if (parsed.dialect !== 'sqlite' || parsed.path === ':memory:') {
    log(
      `Database migrations pending (${pending.join(', ')}). Back up Postgres with pg_dump first.`,
    );
    return null;
  }
  const dir = join(dirname(parsed.path), 'backups');
  mkdirSync(dir, { recursive: true });
  const stamp = nowIso().replace(/[:.]/g, '-');
  const file = join(dir, `clovolio-before-${version}-${stamp}.db`);
  await sql`vacuum into ${file}`.execute(db.db);
  const old = readdirSync(dir)
    .filter((f) => /^clovolio-before-.*\.db$/.test(f))
    .sort()
    .reverse()
    .slice(KEEP);
  for (const f of old) rmSync(join(dir, f));
  log(`Saved a copy of the database before migrating: ${file}`);
  return file;
}

const parts = (v: string) => v.split('.').map((x) => Number.parseInt(x, 10)); // not money

/** A breaking upgrade: the major changed, or the minor while still 0.x. */
export function isMajorUpgrade(from: string, to: string): boolean {
  const [a = 0, b = 0] = parts(from);
  const [c = 0, d = 0] = parts(to);
  if (c !== a) return c > a;
  return a === 0 && d > b;
}

/** After migrating: remember this version and raise a notice for a major upgrade. */
export async function recordVersion(db: Db, version: string, snapshot: string | null) {
  const prev = await db.db
    .selectFrom('kv')
    .select('value')
    .where('key', '=', 'app.version')
    .executeTakeFirst();
  const now = nowIso();
  const put = async (key: string, value: string) =>
    db.db
      .insertInto('kv')
      .values({ key, value, updated_at: now })
      .onConflict((oc) => oc.column('key').doUpdateSet({ value, updated_at: now }))
      .execute();
  if (prev && isMajorUpgrade(prev.value, version))
    await put('upgrade.notice', JSON.stringify({ from: prev.value, to: version, snapshot }));
  await put('app.version', version);
}
