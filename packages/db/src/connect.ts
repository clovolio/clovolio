import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import SQLite from 'better-sqlite3';
import { Kysely, PostgresDialect, SqliteDialect } from 'kysely';
import pg from 'pg';
import type { Database } from './types.ts';

export type DialectName = 'sqlite' | 'postgres';

export interface Db {
  db: Kysely<Database>;
  dialect: DialectName;
  close(): Promise<void>;
}

/** Parse DATABASE_URL: `file:<path>` (SQLite, default) or `postgres://…`. */
export function parseDatabaseUrl(
  url: string,
): { dialect: 'sqlite'; path: string } | { dialect: 'postgres'; url: string } {
  if (/^postgres(ql)?:\/\//.test(url)) return { dialect: 'postgres', url };
  if (url.startsWith('file:')) {
    const path = url.slice('file:'.length);
    if (!path) throw new Error('DATABASE_URL file: path is empty');
    return { dialect: 'sqlite', path };
  }
  throw new Error('DATABASE_URL must start with file: (SQLite) or postgres:// (Postgres)');
}

export interface ConnectOptions {
  /** Postgres only: schema to use (tests create one per run). */
  searchPath?: string;
}

export function connect(url: string, opts: ConnectOptions = {}): Db {
  const parsed = parseDatabaseUrl(url);
  if (parsed.dialect === 'sqlite') {
    if (parsed.path !== ':memory:') mkdirSync(dirname(parsed.path), { recursive: true });
    const sqlite = new SQLite(parsed.path);
    sqlite.pragma('journal_mode = WAL');
    sqlite.pragma('foreign_keys = ON');
    sqlite.pragma('busy_timeout = 5000');
    sqlite.pragma('synchronous = NORMAL');
    const db = new Kysely<Database>({ dialect: new SqliteDialect({ database: sqlite }) });
    return { db, dialect: 'sqlite', close: () => db.destroy() };
  }
  const pool = new pg.Pool({
    connectionString: parsed.url,
    max: 10,
    // Keep idle connections for 5 minutes (the default is 10 s): a home server is often quiet for
    // a while, and opening a new connection adds a noticeable delay to the next request.
    idleTimeoutMillis: 5 * 60_000,
    ...(opts.searchPath ? { options: `-c search_path=${opts.searchPath}` } : {}),
  });
  const db = new Kysely<Database>({ dialect: new PostgresDialect({ pool }) });
  return { db, dialect: 'postgres', close: () => db.destroy() };
}
