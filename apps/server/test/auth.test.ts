import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { OWNER, type TestApp, client, cookieOf, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
beforeEach(async () => {
  t = await makeApp();
});
afterEach(async () => t.close());

describe('health and config', () => {
  it('reports health and liveness', async () => {
    const api = client(t.app);
    expect((await api('GET', '/health')).json()).toEqual({ status: 'ok', db: 'ok' });
    expect((await api('GET', '/health/liveness')).json()).toEqual({ status: 'ok' });
  });
  it('says setup is required until the first user exists', async () => {
    const api = client(t.app);
    const before = (await api('GET', '/config')).json();
    expect(before).toMatchObject({
      setupRequired: true,
      serverName: null,
      httpWarning: false,
      features: { email: false, ai: false },
    });
    expect(before.platformSources.map((s: { id: string }) => s.id)).toEqual(['manual', 'file']);
    await setupOwner(t.app);
    expect((await api('GET', '/config')).json()).toMatchObject({
      setupRequired: false,
      serverName: 'Home server',
    });
  });
});

describe('setup', () => {
  it('creates the owner and logs them in', async () => {
    const res = await client(t.app)('POST', '/setup', OWNER);
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({
      user: { name: 'Sari', email: 'sari@example.com', role: 'owner', language: 'en' },
      household: { name: 'Home server', baseCurrency: 'IDR' },
    });
    const me = await client(t.app, cookieOf(res))('GET', '/auth/me');
    expect(me.statusCode).toBe(200);
  });
  it('is locked once a user exists, and the attempt is audited', async () => {
    await setupOwner(t.app);
    const res = await client(t.app)('POST', '/setup', { ...OWNER, email: 'other@example.com' });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('setup_locked');
    const audit = await t.db.db.selectFrom('audit_log').select('action').execute();
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['setup', 'setup.locked_attempt']),
    );
  });
  it('rejects short passwords and bad input', async () => {
    const api = client(t.app);
    expect((await api('POST', '/setup', { ...OWNER, password: 'short' })).json().error.code).toBe(
      'weak_password',
    );
    expect((await api('POST', '/setup', { ...OWNER, baseCurrency: 'BTC' })).statusCode).toBe(400);
    expect((await api('POST', '/setup', { ...OWNER, email: 'nope' })).statusCode).toBe(400);
  });
  it('requires the CSRF header on mutating requests', async () => {
    const res = await t.app.inject({ method: 'POST', url: '/api/v1/setup', payload: OWNER });
    expect(res.statusCode).toBe(403);
    expect(res.json().error.code).toBe('csrf');
  });
});

describe('login', () => {
  beforeEach(async () => {
    await setupOwner(t.app);
  });

  it('gives the same error for an unknown email and a wrong password', async () => {
    const api = client(t.app);
    const a = await api('POST', '/auth/login', {
      email: 'nobody@example.com',
      password: 'whatever-123',
    });
    const b = await api('POST', '/auth/login', {
      email: OWNER.email,
      password: 'wrong password 1',
    });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json()).toEqual(b.json());
    expect(a.json().error.message).toBe('Email or password is not right.');
  });

  it('limits failed tries to 5 per 15 minutes per IP and email', async () => {
    const api = client(t.app);
    for (let i = 0; i < 5; i++) {
      expect(
        (await api('POST', '/auth/login', { email: OWNER.email, password: `wrong ${i} password` }))
          .statusCode,
      ).toBe(401);
    }
    const blocked = await api('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('too_many_attempts');
    // other emails are not blocked
    expect(
      (await api('POST', '/auth/login', { email: 'x@example.com', password: 'wrong-pass-1' }))
        .statusCode,
    ).toBe(401);
    t.clock.set(new Date(t.clock.now().getTime() + 16 * 60 * 1000));
    expect(
      (await api('POST', '/auth/login', { email: OWNER.email, password: OWNER.password }))
        .statusCode,
    ).toBe(200);
  });

  it('sets a secure-by-default session cookie, 30 days only with "keep me logged in"', async () => {
    const api = client(t.app);
    const short = await api('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const sessionSetCookie = (res: typeof short) =>
      [res.headers['set-cookie']]
        .flat()
        .map(String)
        .find((c) => c.startsWith('clovolio_session='));
    const c1 = sessionSetCookie(short);
    expect(c1).toMatch(/HttpOnly/i);
    expect(c1).toMatch(/SameSite=Lax/i);
    expect(c1).not.toMatch(/Max-Age/i);
    const long = await api('POST', '/auth/login', {
      email: OWNER.email.toUpperCase(),
      password: OWNER.password,
      remember: true,
    });
    expect(sessionSetCookie(long)).toMatch(/Max-Age=2592000/);
    const sessions = await t.db.db.selectFrom('sessions').select('token_hash').execute();
    expect(sessions.every((s) => /^[0-9a-f]{64}$/.test(s.token_hash))).toBe(true);
  });

  it('expires short sessions after 12 hours', async () => {
    const res = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const api = client(t.app, cookieOf(res));
    expect((await api('GET', '/auth/me')).statusCode).toBe(200);
    t.clock.set(new Date(t.clock.now().getTime() + 13 * 60 * 60 * 1000));
    expect((await api('GET', '/auth/me')).statusCode).toBe(401);
  });

  it('updates own name and language (viewers too)', async () => {
    const res = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const api = client(t.app, cookieOf(res));
    const me = await api('PATCH', '/auth/me', { language: 'id', name: 'Sari W.' });
    expect(me.json().user).toMatchObject({ language: 'id', name: 'Sari W.' });
    expect((await api('PATCH', '/auth/me', { language: 'fr' })).statusCode).toBe(400);
  });

  it('logs out', async () => {
    const res = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const api = client(t.app, cookieOf(res));
    expect((await api('POST', '/auth/logout')).statusCode).toBe(200);
    expect((await api('GET', '/auth/me')).statusCode).toBe(401);
  });

  it('changes the password and drops other sessions', async () => {
    const r1 = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const other = client(t.app, cookieOf(r1));
    const r2 = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const api = client(t.app, cookieOf(r2));
    expect(
      (
        await api('POST', '/auth/password', {
          currentPassword: 'nope nope nope',
          newPassword: 'a new password 1',
        })
      ).json().error.code,
    ).toBe('wrong_password');
    expect(
      (
        await api('POST', '/auth/password', {
          currentPassword: OWNER.password,
          newPassword: 'short',
        })
      ).json().error.code,
    ).toBe('weak_password');
    const ok = await api('POST', '/auth/password', {
      currentPassword: OWNER.password,
      newPassword: 'a new password 1',
    });
    expect(ok.statusCode).toBe(200);
    expect((await other('GET', '/auth/me')).statusCode).toBe(401);
    expect((await client(t.app, cookieOf(ok))('GET', '/auth/me')).statusCode).toBe(200);
    expect(
      (
        await client(t.app)('POST', '/auth/login', {
          email: OWNER.email,
          password: 'a new password 1',
        })
      ).statusCode,
    ).toBe(200);
  });

  it('a browser that logged in before is not locked out by failures from elsewhere', async () => {
    const first = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const set = [first.headers['set-cookie']].flat().map(String);
    const device = set.find((c) => c.startsWith('clovolio_device='));
    expect(device).toMatch(/HttpOnly/i);
    expect(device).toMatch(/SameSite=Lax/i);
    const deviceCookie = device!.split(';')[0]!;
    const login = (ip: string, password: string, cookie?: string) =>
      t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: ip,
        headers: { 'x-requested-with': 't', ...(cookie ? { cookie } : {}) },
        payload: { email: OWNER.email, password },
      });
    for (let i = 0; i < 20; i++) await login(`198.51.100.${i}`, 'wrong password!');
    expect((await login('203.0.113.7', OWNER.password)).json().error.code).toBe(
      'too_many_attempts',
    );
    const value = deviceCookie.split('=')[1]!;
    const unsigned = decodeURIComponent(value).replace(/\.[^.]+$/, '');
    for (const forged of [
      `clovolio_device=${encodeURIComponent(unsigned)}`,
      `clovolio_device=${value.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'))}`,
    ])
      expect((await login('203.0.113.7', OWNER.password, forged)).json().error.code).toBe(
        'too_many_attempts',
      );
    const ok = await login('203.0.113.7', OWNER.password, deviceCookie);
    expect(ok.statusCode).toBe(200);
    // The cookie is not a session: it does not log anyone in.
    expect((await client(t.app, deviceCookie)('GET', '/auth/me')).statusCode).toBe(401);
  });

  it('rejects unsigned or tampered cookies', async () => {
    const res = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    const cookie = cookieOf(res);
    const tampered = cookie.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
    expect((await client(t.app, tampered)('GET', '/auth/me')).statusCode).toBe(401);
  });
});

describe('security headers and logging', () => {
  it('sends the strict CSP and no HSTS on http', async () => {
    const res = await client(t.app)('GET', '/health');
    const csp = String(res.headers['content-security-policy']);
    for (const d of [
      "default-src 'self'",
      "script-src 'self'",
      "style-src 'self'",
      "img-src 'self' data:",
      "connect-src 'self'",
      "frame-ancestors 'none'",
    ]) {
      expect(csp).toContain(d);
    }
    expect(csp).not.toContain('unsafe-inline');
    expect(csp).not.toContain('upgrade-insecure-requests');
    expect(res.headers['strict-transport-security']).toBeUndefined();
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
  it('redacts secrets in logs', async () => {
    t.app.log.info(
      {
        body: { password: 'hunter2-secret', apiKey: 'k-123' },
        req: { headers: { cookie: 'clovolio_session=abc' } },
      },
      'probe',
    );
    const line = t.logs.find((l) => l.includes('probe'))!;
    expect(line).not.toContain('hunter2-secret');
    expect(line).not.toContain('k-123');
    expect(line).not.toContain('clovolio_session=abc');
    expect(line).toContain('[redacted]');
  });
  it('returns JSON errors for unknown API routes', async () => {
    const res = await client(t.app)('GET', '/nope');
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });
});
