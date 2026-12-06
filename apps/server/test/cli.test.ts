import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { run } from '../src/cli.ts';
import { OWNER, type TestApp, client, makeApp, setupOwner } from './helpers.ts';

let t: TestApp;
beforeEach(async () => {
  t = await makeApp();
});
afterEach(async () => t.close());

function capture() {
  const lines: string[] = [];
  return {
    lines,
    out: {
      log: (s: string) => lines.push(s),
      error: (s: string) => lines.push(`ERR ${s}`),
    } as unknown as Console,
  };
}

describe('clovolio CLI', () => {
  it('migrates and prints help', async () => {
    const c = capture();
    expect(await run(['migrate'], { DATABASE_URL: t.db.url }, c.out)).toBe(0);
    expect(await run([], {}, c.out)).toBe(1);
    expect(await run(['nope'], { DATABASE_URL: t.db.url }, c.out)).toBe(1);
  });

  it('resets a password, drops sessions and prints the new one once', async () => {
    const { api } = await setupOwner(t.app);
    const c = capture();
    expect(await run(['reset-password', OWNER.email], { DATABASE_URL: t.db.url }, c.out)).toBe(0);
    const pw = /: (\S+)\n/.exec(c.lines[0]!)![1]!;
    expect((await api('GET', '/auth/me')).statusCode).toBe(401);
    expect(
      (await client(t.app)('POST', '/auth/login', { email: OWNER.email, password: pw })).statusCode,
    ).toBe(200);
    expect(
      await run(['reset-password', 'nobody@example.com'], { DATABASE_URL: t.db.url }, c.out),
    ).toBe(1);
  });

  it('turns off two-step login for a user who lost their codes', async () => {
    await setupOwner(t.app);
    await t.db.db.updateTable('users').set({ totp_secret_enc: 'v1.x.y.z' }).execute();
    const c = capture();
    expect(await run(['reset-totp', OWNER.email], { DATABASE_URL: t.db.url }, c.out)).toBe(0);
    const u = await t.db.db.selectFrom('users').select('totp_secret_enc').executeTakeFirstOrThrow();
    expect(u.totp_secret_enc).toBeNull();
    const login = await client(t.app)('POST', '/auth/login', {
      email: OWNER.email,
      password: OWNER.password,
    });
    expect(login.json().user.email).toBe(OWNER.email);
  });

  it('creates a viewer and seeds demo data once', async () => {
    const { api } = await setupOwner(t.app);
    const c = capture();
    expect(
      await run(
        ['create-user', 'v@example.com', '--name', 'Vee'],
        { DATABASE_URL: t.db.url },
        c.out,
      ),
    ).toBe(0);
    const pw = /password: (\S+)$/.exec(c.lines[0]!)![1]!;
    const login = await client(t.app)('POST', '/auth/login', {
      email: 'v@example.com',
      password: pw,
    });
    expect(login.json().user.role).toBe('viewer');
    expect(await run(['seed-demo'], { DATABASE_URL: t.db.url, TZ: 'Asia/Jakarta' }, c.out)).toBe(0);
    expect(await run(['seed-demo'], { DATABASE_URL: t.db.url }, c.out)).toBe(1);
    const goals = (await api('GET', '/goals')).json();
    expect(goals.items).toHaveLength(3);
    expect(goals.latestMonth).not.toBeNull();
    const summary = (await api('GET', '/summary')).json();
    expect(summary.total).not.toBeNull();
    expect(summary.change).not.toBeNull();
  });
});
