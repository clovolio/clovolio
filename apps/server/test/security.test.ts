import { createHash } from 'node:crypto';
import { afterEach, describe, expect, it } from 'vitest';
import { validateBackup } from '@clovolio/core';
import { loadConfig } from '../src/config.ts';
import { encryptBackup } from '../src/lib/backup-crypto.ts';
import { type TestApp, OWNER, client, makeApp, setupOwner } from './helpers.ts';

let t: TestApp | null = null;
afterEach(async () => {
  // Some tests do not start an app; close each one once.
  await t?.close();
  t = null;
});
const T = () => t!;

describe('security review fixes', () => {
  it('TRUST_PROXY never trusts every hop', () => {
    const base = { SESSION_SECRET: 'x'.repeat(40) };
    expect(loadConfig(base).trustProxy).toBe(false);
    expect(loadConfig({ ...base, TRUST_PROXY: 'true' }).trustProxy).toBe(1);
    expect(loadConfig({ ...base, TRUST_PROXY: '2' }).trustProxy).toBe(2);
    expect(loadConfig({ ...base, TRUST_PROXY: '10.0.0.0/8, 127.0.0.1' }).trustProxy).toBe(
      '10.0.0.0/8, 127.0.0.1',
    );
    expect(() => loadConfig({ ...base, TRUST_PROXY: 'every$thing' })).toThrow(/TRUST_PROXY/);
  });

  it('a spoofed X-Forwarded-For does not reset the login limit behind one proxy', async () => {
    t = await makeApp({}, { TRUST_PROXY: 'true' });
    await setupOwner(t.app);
    const tryLogin = (xff: string) =>
      T().app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { 'x-requested-with': 't', 'x-forwarded-for': `${xff}, 203.0.113.9` },
        payload: { email: OWNER.email, password: 'wrong password!' },
      });
    for (let i = 0; i < 5; i++) expect((await tryLogin(`198.51.100.${i}`)).statusCode).toBe(401);
    expect((await tryLogin('198.51.100.99')).json().error.code).toBe('too_many_attempts');
  });

  it('20 failures for one email from many addresses pause that email', async () => {
    t = await makeApp();
    await setupOwner(t.app);
    const from = (ip: string) =>
      T().app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: ip,
        headers: { 'x-requested-with': 't' },
        payload: { email: OWNER.email, password: 'wrong password!' },
      });
    for (let i = 0; i < 20; i++) await from(`192.0.2.${i}`);
    const r = await t.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: '192.0.2.200',
      headers: { 'x-requested-with': 't' },
      payload: { email: OWNER.email, password: OWNER.password },
    });
    expect(r.json().error.code).toBe('too_many_attempts');
  });

  it('percent-encoded API paths still need the CSRF header', async () => {
    t = await makeApp();
    for (const url of ['/%61pi/v1/setup', '/api/v1/%73etup']) {
      const res = await T().app.inject({ method: 'POST', url, payload: OWNER });
      expect(res.statusCode).toBe(403);
      expect(res.json().error.code).toBe('csrf');
    }
  });

  it('percent-encoded API paths still count against route rate limits', async () => {
    t = await makeApp();
    const codes: number[] = [];
    for (let i = 0; i < 15; i++) {
      const res = await T().app.inject({
        method: 'POST',
        url: '/%61pi/v1/auth/totp',
        headers: { 'x-requested-with': 't' },
        payload: { ticket: 'x'.repeat(40), code: '000000' },
      });
      codes.push(res.statusCode);
    }
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes.slice(10).every((c) => c === 429)).toBe(true);
  });

  it('percent-encoded API paths still read the session', async () => {
    t = await makeApp();
    const { cookie } = await setupOwner(t.app);
    const res = await t.app.inject({
      method: 'GET',
      url: '/%61pi/v1/auth/me',
      headers: { cookie },
    });
    expect(res.statusCode).toBe(200);
  });

  it('checks the login before parsing a large body', async () => {
    t = await makeApp();
    await setupOwner(t.app);
    for (const url of [
      '/api/v1/backup/validate',
      '/api/v1/backup/restore',
      '/api/v1/import/parse',
      '/api/v1/import/preview',
      '/api/v1/import/commit',
    ]) {
      const res = await T().app.inject({
        method: 'POST',
        url,
        headers: { 'x-requested-with': 't', 'content-type': 'application/json' },
        payload: '{"content": broken',
      });
      expect(res.statusCode, url).toBe(401);
    }
  });

  it('requests without a session still count against the global limit', async () => {
    t = await makeApp({}, { RATE_LIMIT_PER_MINUTE: '60' });
    const codes = new Set<number>();
    for (let i = 0; i < 61; i++)
      codes.add((await T().app.inject({ method: 'GET', url: '/api/v1/auth/me' })).statusCode);
    expect([...codes]).toEqual([401, 429]);
  });

  it('invite tokens do not reach the logs', async () => {
    t = await makeApp({ mailer: null });
    const { api } = await setupOwner(t.app);
    const { link } = (await api('POST', '/users', { email: 'x@example.com' })).json();
    const token = link.split('/invite/')[1];
    await client(t.app)('GET', `/invites/${token}`);
    expect(t.logs.join('')).toContain('/invites/[redacted]');
    expect(t.logs.join('')).not.toContain(token);
  });

  it('refuses edited Argon2 costs and wrong sizes before deriving a key', async () => {
    t = await makeApp();
    const { api } = await setupOwner(t.app);
    const env = await encryptBackup('{}', 'a long passphrase');
    for (const bad of [
      { ...env, kdf: { ...env.kdf, m: 4294967295 } },
      { ...env, kdf: { ...env.kdf, t: 1000000 } },
      { ...env, kdf: { ...env.kdf, salt: 'AAAA' } },
      { ...env, cipher: { ...env.cipher, tag: 'AAAA' } },
    ]) {
      const res = await api('POST', '/backup/validate', {
        content: JSON.stringify(bad),
        passphrase: 'a long passphrase',
      });
      expect(res.json().error.code).toBe('not_a_backup');
    }
  });

  it('a backup must name a supported base currency', () => {
    const r = validateBackup({
      format: 'clovolio-backup',
      version: 1,
      baseCurrency: 'ZZZ',
      data: {},
    });
    expect(r).toEqual({ ok: false, errors: [{ code: 'bad_value', field: 'baseCurrency' }] });
  });

  it('push subscriptions only for browser push services', async () => {
    t = await makeApp();
    const { api } = await setupOwner(t.app);
    const keys = { p256dh: 'p', auth: 'a' };
    for (const endpoint of [
      'https://169.254.169.254/latest',
      'https://10.0.0.5:8443/admin',
      'https://fcm.googleapis.com:8443/x',
      'https://evil.example.com/fcm.googleapis.com',
    ])
      expect((await api('POST', '/push/subscriptions', { endpoint, keys })).json().error.code).toBe(
        'invalid_push_endpoint',
      );
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/abc',
      'https://updates.push.services.mozilla.com/wpush/v2/abc',
      'https://wns2-sg2p.notify.windows.com/w/?token=abc',
      'https://web.push.apple.com/abc',
    ])
      expect((await api('POST', '/push/subscriptions', { endpoint, keys })).statusCode).toBe(200);
  });

  it('recovery codes are stored with a keyed hash', async () => {
    t = await makeApp();
    const { api } = await setupOwner(t.app);
    const { base32Decode, hotp } = await import('../src/lib/totp.ts');
    const { secret } = (await api('POST', '/auth/totp/setup')).json();
    const code = hotp(base32Decode(secret), Math.floor(t.clock.now().getTime() / 30000));
    const codes = (await api('POST', '/auth/totp/confirm', { code })).json().recoveryCodes;
    const stored = (await t.db.db.selectFrom('recovery_codes').select('code_hash').execute()).map(
      (r) => r.code_hash,
    );
    expect(stored).not.toContain(createHash('sha256').update(codes[0]).digest('hex'));
  });
});
