import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import readXlsxFile from 'read-excel-file/node';
import { run } from '../src/cli.ts';
import { type Api, type TestApp, makeApp, setupOwner, viewerClient } from './helpers.ts';

let t: TestApp;
let api: Api;
let householdId: string;
const PASS = 'correct horse staple';

async function seed(a: Api) {
  const bank = (await a('POST', '/platforms', { name: 'BCA', kind: 'bank' })).json().id;
  const cash = (
    await a('POST', `/platforms/${bank}/holdings`, { name: 'Tahapan', unit: 'IDR' })
  ).json().id;
  await a('POST', '/goals', {
    name: 'Cash floor',
    kind: 'floor',
    measure: 'classes',
    classes: ['cash'],
    currency: 'IDR',
    amount: '10000000',
  });
  await a('PUT', '/checkins/2026-11/draft', { values: { [cash]: '20000000' }, rates: {} });
  await a('POST', '/checkins/2026-11/save', { version: 1 });
  await a('POST', '/life-events', { month: '2026-10', name: 'Roof' });
  await a('POST', '/assets', {
    name: 'House',
    kind: 'property',
    currency: 'IDR',
    ratePct: '0',
    acquiredMonth: '2026-10',
    value: '900000000',
  });
  await a('PUT', '/display-currencies', { codes: ['USD'] });
  return { bank, cash };
}

beforeEach(async () => {
  t = await makeApp();
  ({ api, householdId } = await setupOwner(t.app));
  await seed(api);
});
afterEach(async () => t.close());

describe('backup', () => {
  it('exports an encrypted file by default and never includes secrets', async () => {
    expect(
      (await api('POST', '/backup/export', { encrypt: true, passphrase: 'short' })).json().error
        .code,
    ).toBe('weak_passphrase');
    const enc = (await api('POST', '/backup/export', { encrypt: true, passphrase: PASS })).json();
    expect(enc.fileName).toMatch(/^clovolio-backup-\d{4}-\d{2}-\d{2}\.json\.enc$/);
    const env = JSON.parse(enc.content);
    expect(env).toMatchObject({
      format: 'clovolio-backup-encrypted',
      version: 1,
      kdf: { alg: 'argon2id' },
      cipher: { alg: 'aes-256-gcm' },
    });
    expect(enc.content).not.toContain('Tahapan');
    const plain = (await api('POST', '/backup/export', { encrypt: false })).json();
    const file = JSON.parse(plain.content);
    expect(file).toMatchObject({
      format: 'clovolio-backup',
      version: 1,
      baseCurrency: 'IDR',
      household: { name: 'Home server' },
    });
    expect(file.data.platforms).toHaveLength(1);
    expect(file.members).toEqual([
      { name: 'Sari', email: 'sari@example.com', role: 'owner', language: 'en' },
    ]);
    for (const secret of [
      'password_hash',
      'token_hash',
      'totp_secret_enc',
      'household_id',
      'sessions',
      'endpoint',
    ])
      expect(plain.content).not.toContain(secret);
    const audit = await t.db.db
      .selectFrom('audit_log')
      .select('action')
      .where('action', '=', 'backup.export')
      .execute();
    expect(audit).toHaveLength(2);
  });

  it('info: what a backup would hold, owners only', async () => {
    const info = (await api('GET', '/backup/info')).json();
    expect(info.months).toBe(1);
    expect(info.counts).toMatchObject({
      platforms: 1,
      holdings: 1,
      checkins: 1,
      goals: 1,
      life_events: 1,
    });
    const viewer = await viewerClient(t, householdId);
    expect((await viewer('GET', '/backup/info')).statusCode).toBe(403);
  });

  it('validates: wrong passphrase, not a backup, and a per-table summary', async () => {
    const enc = (await api('POST', '/backup/export', { encrypt: true, passphrase: PASS })).json()
      .content;
    expect((await api('POST', '/backup/validate', { content: enc })).json().error.code).toBe(
      'passphrase_required',
    );
    expect(
      (await api('POST', '/backup/validate', { content: enc, passphrase: 'not the one!' })).json()
        .error.code,
    ).toBe('wrong_passphrase');
    expect(
      (await api('POST', '/backup/validate', { content: '{"hello":1}' })).json().error.code,
    ).toBe('not_a_backup');
    expect((await api('POST', '/backup/validate', { content: 'nope' })).json().error.code).toBe(
      'not_a_backup',
    );
    const v = (await api('POST', '/backup/validate', { content: enc, passphrase: PASS })).json();
    expect(v).toMatchObject({
      encrypted: true,
      baseCurrency: 'IDR',
      counts: { platforms: 1, checkins: 1, goals: 1 },
    });
    expect(v.summary.platforms).toEqual({ incoming: 1, new: 0, updated: 0, kept: 1 });
  });

  it('restores into a fresh server (replace) and merges into an existing one', async () => {
    const content = (
      await api('POST', '/backup/export', { encrypt: true, passphrase: PASS })
    ).json().content;
    const other = await makeApp();
    try {
      const { api: api2 } = await setupOwner(other.app);
      expect(
        (
          await api2('POST', '/backup/restore', { content, passphrase: PASS, mode: 'replace' })
        ).json(),
      ).toEqual({ ok: true, mode: 'replace' });
      const goals = (await api2('GET', '/goals')).json();
      expect(goals.items[0]).toMatchObject({
        name: 'Cash floor',
        evaluation: { status: 'safe', current: '20000000' },
      });
      const tl = (await api2('GET', '/timeline')).json();
      expect(tl.illiquidLatest).toBe('900000000');
      expect((await api2('GET', '/life-events')).json().items).toMatchObject([{ name: 'Roof' }]);
      expect((await api2('GET', '/assets')).json().items).toMatchObject([
        { name: 'House', values: [{ month: '2026-10', value: '900000000', source: 'purchase' }] },
      ]);
      expect((await api2('GET', '/settings')).json().displayCurrencies).toEqual(['USD']);
      // Merge on the second server: a new goal there, then the original file again changes nothing old.
      await api2('POST', '/goals', {
        name: 'Only here',
        kind: 'floor',
        measure: 'classes',
        classes: ['cash'],
        currency: 'IDR',
        amount: '1',
      });
      await api2('POST', '/backup/restore', { content, passphrase: PASS, mode: 'merge' });
      expect(
        (await api2('GET', '/goals')).json().items.map((g: { name: string }) => g.name),
      ).toEqual(['Cash floor', 'Only here']);
    } finally {
      await other.close();
    }
  });

  it('merges newer records from another server by natural key', async () => {
    const other = await makeApp();
    try {
      const { api: api2 } = await setupOwner(other.app);
      const ids = await seed(api2);
      // On the other server November changed later.
      await other.db.db
        .updateTable('checkin_values')
        .set({ amount: '25000000' })
        .where('holding_id', '=', ids.cash)
        .execute();
      await other.db.db
        .updateTable('checkins')
        .set({ updated_at: '2026-12-31T00:00:00.000Z' })
        .where('month', '=', '2026-11')
        .execute();
      const content = (await api2('POST', '/backup/export', { encrypt: false })).json().content;
      const v = (await api('POST', '/backup/validate', { content })).json();
      expect(v.summary.checkins).toEqual({ incoming: 1, new: 0, updated: 1, kept: 0 });
      // Same platform by name; the other server's copy is newer, so it wins and is not duplicated.
      expect(v.summary.platforms).toEqual({ incoming: 1, new: 0, updated: 1, kept: 0 });
      await api('POST', '/backup/restore', { content, mode: 'merge' });
      const nov = (await api('GET', '/checkins/2026-11')).json();
      expect(Object.values(nov.values)).toEqual(['25000000']);
      expect((await api('GET', '/platforms')).json().items).toHaveLength(1);
    } finally {
      await other.close();
    }
  });

  it('exports a one-way .xlsx with a sheet per table, owners only', async () => {
    const res = await t.app.inject({
      method: 'GET',
      url: '/api/v1/export.xlsx',
      headers: { cookie: await loginCookie() },
    });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-disposition']).toMatch(/clovolio-\d{4}-\d{2}-\d{2}\.xlsx/);
    const sheets = (await readXlsxFile(res.rawPayload)) as unknown as {
      sheet: string;
      data: unknown[][];
    }[];
    expect(sheets.map((s) => s.sheet)).toContain('checkin_values');
    expect(sheets.find((s) => s.sheet === 'checkin_values')!.data[1]).toContain('20000000');
    const viewer = await viewerClient(t, householdId);
    expect((await viewer('POST', '/backup/export', { encrypt: false })).statusCode).toBe(403);
  });

  it('backs up and restores from the CLI', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'clovolio-cli-'));
    const out = join(dir, 'b.json.enc');
    const lines: string[] = [];
    const c = {
      log: (s: string) => lines.push(s),
      error: (s: string) => lines.push(`ERR ${s}`),
    } as unknown as Console;
    expect(await run(['backup', '--out', out], { DATABASE_URL: t.db.url }, c)).toBe(1);
    expect(
      await run(
        ['backup', '--out', out],
        { DATABASE_URL: t.db.url, CLOVOLIO_BACKUP_PASSPHRASE: PASS },
        c,
      ),
    ).toBe(0);
    expect(JSON.parse(readFileSync(out, 'utf8')).format).toBe('clovolio-backup-encrypted');
    expect(
      await run(
        ['restore', out, '--mode', 'replace'],
        { DATABASE_URL: t.db.url, CLOVOLIO_BACKUP_PASSPHRASE: PASS },
        c,
      ),
    ).toBe(0);
    expect(lines.at(-1)).toMatch(/Restored/);
  });
});

async function loginCookie() {
  const res = await t.app.inject({
    method: 'POST',
    url: '/api/v1/auth/login',
    headers: { 'x-requested-with': 't' },
    payload: { email: 'sari@example.com', password: 'correct horse battery' },
  });
  return String(res.headers['set-cookie']).split(';')[0]!;
}
