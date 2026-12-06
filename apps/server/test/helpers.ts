import { Writable } from 'node:stream';
import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';
import { type TestDb, createTestDb } from '@clovolio/db/testing';
import { newId, nowIso } from '@clovolio/db';
import { type BuildAppOptions, buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';
import { hashPassword } from '../src/lib/password.ts';

export const NOW = new Date('2026-12-05T10:00:00Z');

export interface TestApp {
  app: FastifyInstance;
  db: TestDb;
  logs: string[];
  clock: { now: () => Date; set(d: Date): void };
  close(): Promise<void>;
}

export async function makeApp(
  extra: Partial<BuildAppOptions> = {},
  env: Record<string, string> = {},
): Promise<TestApp> {
  const db = await createTestDb(extra.migrationFolders ?? []);
  let now = NOW;
  const clock = { now: () => now, set: (d: Date) => (now = d) };
  const logs: string[] = [];
  const stream = new Writable({
    write(chunk, _enc, cb) {
      logs.push(String(chunk));
      cb();
    },
  });
  const config = loadConfig({
    SESSION_SECRET: 'x'.repeat(40),
    DATABASE_URL: db.url,
    LOG_LEVEL: 'info',
    ...env,
  });
  const offline = (async () => {
    throw new Error('network is disabled in tests');
  }) as typeof fetch;
  const app = await buildApp({
    fetch: offline,
    config,
    db,
    clock,
    webRoot: null,
    ...extra,
    logger: extra.logger ?? {
      level: 'info',
      stream,
      redact: { paths: (await import('../src/app.ts')).REDACT_PATHS, censor: '[redacted]' },
      serializers: (await import('../src/app.ts')).LOG_SERIALIZERS,
    },
  });
  await app.ready();
  return {
    app,
    db,
    logs,
    clock,
    close: async () => {
      await app.close();
      await db.close();
    },
  };
}

export type Api = (
  method: InjectOptions['method'],
  url: string,
  body?: unknown,
) => Promise<LightMyRequestResponse>;

/** Inject with the CSRF header and a session cookie. */
export function client(app: FastifyInstance, cookie?: string): Api {
  return (method, url, body) =>
    app.inject({
      method,
      url: `/api/v1${url}`,
      headers: { 'x-requested-with': 'test', ...(cookie ? { cookie } : {}) },
      ...(body !== undefined ? { payload: body as object } : {}),
    });
}

export function cookieOf(res: { headers: Record<string, unknown> }): string {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : [raw];
  const c = list.find((x) => String(x).startsWith('clovolio_session='));
  if (!c) throw new Error('no session cookie');
  return String(c).split(';')[0]!;
}

export const OWNER = {
  serverName: 'Home server',
  name: 'Sari',
  email: 'sari@example.com',
  password: 'correct horse battery',
  baseCurrency: 'IDR',
  language: 'en',
};

/** Run first-run setup and return an owner client. */
export async function setupOwner(
  app: FastifyInstance,
): Promise<{ api: Api; cookie: string; householdId: string }> {
  const res = await client(app)('POST', '/setup', OWNER);
  if (res.statusCode !== 200) throw new Error(`setup failed: ${res.body}`);
  const cookie = cookieOf(res);
  return { api: client(app, cookie), cookie, householdId: res.json().household.id };
}

/** Insert a viewer directly (invites arrive in 0.5) and log in. */
export async function viewerClient(t: TestApp, householdId: string): Promise<Api> {
  const pw = await hashPassword('viewer password 123');
  const now = nowIso();
  await t.db.db
    .insertInto('users')
    .values({
      id: newId(),
      household_id: householdId,
      email: 'viewer@example.com',
      name: 'Viewer',
      password_hash: pw.hash,
      password_params: pw.params,
      role: 'viewer',
      language: 'en',
      totp_secret_enc: null,
      last_login_at: null,
      created_at: now,
      updated_at: now,
    })
    .execute();
  const res = await client(t.app)('POST', '/auth/login', {
    email: 'viewer@example.com',
    password: 'viewer password 123',
  });
  return client(t.app, cookieOf(res));
}
