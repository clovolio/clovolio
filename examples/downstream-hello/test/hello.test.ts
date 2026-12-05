import { afterEach, describe, expect, it } from 'vitest';
import { createTestDb, type TestDb } from '@clovolio/db/testing';
import { buildApp, loadConfig } from '@clovolio/server';
import type { FastifyInstance } from 'fastify';
import { helloOptions } from '../server/hello.ts';

let db: TestDb;
let app: FastifyInstance;
afterEach(async () => {
  await app.close();
  await db.close();
});

describe('downstream hello build', () => {
  it('adds a feature and an authenticated API route through buildApp', async () => {
    db = await createTestDb();
    const config = loadConfig({
      SESSION_SECRET: 'x'.repeat(40),
      DATABASE_URL: db.url,
      LOG_LEVEL: 'silent',
    });
    app = await buildApp({ config, db, webRoot: null, logger: false, ...helloOptions });
    const h = { 'x-requested-with': 'test' };
    expect((await app.inject({ method: 'GET', url: '/api/v1/config' })).json().features.hello).toBe(
      true,
    );
    expect((await app.inject({ method: 'GET', url: '/api/v1/hello' })).statusCode).toBe(401);
    const setup = await app.inject({
      method: 'POST',
      url: '/api/v1/setup',
      headers: h,
      payload: {
        serverName: 'Home',
        name: 'Ana',
        email: 'ana@example.com',
        password: 'long enough pw',
        baseCurrency: 'IDR',
        language: 'en',
      },
    });
    const cookie = String(setup.headers['set-cookie']).split(';')[0]!;
    await app.inject({
      method: 'POST',
      url: '/api/v1/platforms',
      headers: { ...h, cookie },
      payload: { name: 'Bank', kind: 'bank' },
    });
    const res = await app.inject({ method: 'GET', url: '/api/v1/hello', headers: { cookie } });
    expect(res.json()).toEqual({ message: 'Hello, Ana', platforms: 1 });
  });
});
