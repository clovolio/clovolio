import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { type TestApp, makeApp } from './helpers.ts';

let t: TestApp | undefined;
afterEach(async () => t?.close());

describe('serving the web app', () => {
  it('serves assets with long cache, falls back to index.html, keeps API 404s as JSON', async () => {
    const root = mkdtempSync(join(tmpdir(), 'clovolio-web-'));
    mkdirSync(join(root, 'assets'));
    writeFileSync(join(root, 'index.html'), '<!doctype html><div id="app"></div>');
    writeFileSync(join(root, 'assets', 'app-abc123.js'), 'console.log(1)');
    t = await makeApp({ webRoot: root });
    const asset = await t.app.inject({ method: 'GET', url: '/assets/app-abc123.js' });
    expect(asset.statusCode).toBe(200);
    expect(asset.headers['cache-control']).toContain('immutable');
    const home = await t.app.inject({ method: 'GET', url: '/' });
    expect(home.statusCode).toBe(200);
    expect(home.body).toContain('id="app"');
    expect(home.headers['cache-control']).toBe('no-cache');
    const page = await t.app.inject({ method: 'GET', url: '/accounts' });
    expect(page.statusCode).toBe(200);
    expect(page.body).toContain('id="app"');
    expect(page.headers['cache-control']).toBe('no-cache');
    expect(page.headers['content-security-policy']).toContain("script-src 'self'");
    expect((await t.app.inject({ method: 'GET', url: '/missing.js' })).statusCode).toBe(404);
    expect((await t.app.inject({ method: 'GET', url: '/api/v1/nope' })).json().error.code).toBe(
      'not_found',
    );
  });
});
