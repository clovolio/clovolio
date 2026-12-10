import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { base32Decode, hotp } from '../src/lib/totp.ts';
import { type Api, type TestApp, OWNER, client, cookieOf, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
let api: Api;
beforeEach(async () => {
  t = await makeApp();
  ({ api } = await setupOwner(t.app));
});
afterEach(async () => t.close());

const codeAt = (secret: string, d: Date) =>
  hotp(base32Decode(secret), Math.floor(d.getTime() / 30000));
const later = (s: number) => t.clock.set(new Date(t.clock.now().getTime() + s * 1000));

async function enable() {
  const start = (await api('POST', '/auth/totp/setup')).json();
  expect(start.uri).toMatch(
    /^otpauth:\/\/totp\/Clovolio%20\(Home%20server\):sari%40example\.com\?secret=/,
  );
  expect(start.qr).toMatch(/^data:image\/svg\+xml;base64,/);
  expect((await api('POST', '/auth/totp/confirm', { code: '000000' })).json().error.code).toBe(
    'invalid_code',
  );
  const res = await api('POST', '/auth/totp/confirm', {
    code: codeAt(start.secret, t.clock.now()),
  });
  expect(res.statusCode).toBe(200);
  api = client(t.app, cookieOf(res));
  return { secret: start.secret as string, codes: res.json().recoveryCodes as string[] };
}

async function login() {
  return (
    await client(t.app)('POST', '/auth/login', { email: OWNER.email, password: OWNER.password })
  ).json();
}

describe('two-step login', () => {
  it('setup stores the secret encrypted, gives 8 codes and logs out other sessions', async () => {
    const other = client(
      t.app,
      cookieOf(
        await client(t.app)('POST', '/auth/login', {
          email: OWNER.email,
          password: OWNER.password,
        }),
      ),
    );
    const { secret, codes } = await enable();
    expect(codes).toHaveLength(8);
    const row = await t.db.db
      .selectFrom('users')
      .select('totp_secret_enc')
      .executeTakeFirstOrThrow();
    expect(row.totp_secret_enc).toMatch(/^v1\./);
    expect(row.totp_secret_enc).not.toContain(secret);
    const hashes = await t.db.db.selectFrom('recovery_codes').select('code_hash').execute();
    expect(hashes.map((h) => h.code_hash)).not.toContain(codes[0]);
    expect((await other('GET', '/auth/me')).statusCode).toBe(401);
    expect((await api('GET', '/auth/me')).statusCode).toBe(200);
    expect((await api('GET', '/auth/totp/setup')).json()).toEqual({
      enabled: true,
      recoveryCodesLeft: 8,
    });
    expect((await api('POST', '/auth/totp/setup')).json().error.code).toBe('totp_already_on');
    expect(t.logs.join('')).not.toContain(secret);
  });

  it('login asks for a code; codes cannot be replayed; tickets expire', async () => {
    const { secret } = await enable();
    const first = await login();
    expect(first).toEqual({ totpRequired: true, ticket: expect.any(String) });
    const anon = client(t.app);
    expect(
      (await anon('POST', '/auth/totp', { ticket: first.ticket, code: '123456' })).json().error
        .code,
    ).toBe('invalid_code');
    later(30);
    const code = codeAt(secret, t.clock.now());
    const ok = await anon('POST', '/auth/totp', { ticket: first.ticket, code });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().user.email).toBe(OWNER.email);
    // The ticket is gone, and the same code cannot be used again.
    expect(
      (await anon('POST', '/auth/totp', { ticket: first.ticket, code })).json().error.code,
    ).toBe('login_expired');
    const second = await login();
    expect(
      (await anon('POST', '/auth/totp', { ticket: second.ticket, code })).json().error.code,
    ).toBe('invalid_code');
    later(6 * 60);
    expect(
      (
        await anon('POST', '/auth/totp', {
          ticket: second.ticket,
          code: codeAt(secret, t.clock.now()),
        })
      ).json().error.code,
    ).toBe('login_expired');
  });

  it('five wrong codes end the ticket', async () => {
    await enable();
    const { ticket } = await login();
    const anon = client(t.app);
    for (let i = 0; i < 5; i++) await anon('POST', '/auth/totp', { ticket, code: '000000' });
    expect((await anon('POST', '/auth/totp', { ticket, code: '000000' })).json().error.code).toBe(
      'login_expired',
    );
  });

  it('caps wrong codes per user across new tickets', async () => {
    const { secret } = await enable();
    // Each ticket from its own address, so only the per-user cap can stop the guesses.
    const second = (ip: string, ticket: string, code: string) =>
      t.app.inject({
        method: 'POST',
        url: '/api/v1/auth/totp',
        remoteAddress: ip,
        headers: { 'x-requested-with': 't' },
        payload: { ticket, code },
      });
    for (let n = 0; n < 2; n++) {
      const { ticket } = await login();
      for (let i = 0; i < 5; i++)
        expect((await second(`192.0.2.${n}`, ticket, '000000')).json().error.code).toBe(
          'invalid_code',
        );
    }
    const { ticket } = await login();
    const blocked = await second('192.0.2.50', ticket, codeAt(secret, t.clock.now()));
    expect(blocked.statusCode).toBe(429);
    expect(blocked.json().error.code).toBe('too_many_attempts');
    later(16 * 60);
    const fresh = await login();
    expect(
      (await second('192.0.2.51', fresh.ticket, codeAt(secret, t.clock.now()))).statusCode,
    ).toBe(200);
  });

  it('a recovery code works once; disabling needs the password', async () => {
    const { codes } = await enable();
    const anon = client(t.app);
    const a = await login();
    expect(
      (await anon('POST', '/auth/totp', { ticket: a.ticket, code: ` ${codes[0]!.toUpperCase()} ` }))
        .statusCode,
    ).toBe(200);
    const b = await login();
    expect(
      (await anon('POST', '/auth/totp', { ticket: b.ticket, code: codes[0] })).json().error.code,
    ).toBe('invalid_code');
    expect((await api('GET', '/auth/totp/setup')).json().recoveryCodesLeft).toBe(7);
    expect((await api('DELETE', '/auth/totp/setup', { password: 'nope' })).json().error.code).toBe(
      'wrong_password',
    );
    const off = await api('DELETE', '/auth/totp/setup', { password: OWNER.password });
    expect(off.statusCode).toBe(200);
    expect((await login()).user.email).toBe(OWNER.email);
    const audit = await t.db.db.selectFrom('audit_log').select('action').execute();
    expect(audit.map((x) => x.action)).toEqual(
      expect.arrayContaining(['totp.enable', 'login.recovery_code', 'totp.disable']),
    );
  });
});
