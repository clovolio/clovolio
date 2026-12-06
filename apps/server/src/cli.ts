#!/usr/bin/env node
/**
 * clovolio CLI (doc 06 §3): migrate, reset-password, create-user, seed-demo.
 * Runs inside the container: `docker compose exec clovolio clovolio reset-password you@example.com`.
 */
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import { currentMonth } from '@clovolio/core';
import { connect, migrateToLatest, newId, nowIso, parseDatabaseUrl } from '@clovolio/db';
import { backupService } from './modules/backup/service.ts';
import { ConfigError, loadConfig } from './config.ts';
import { seedDemo } from './demo.ts';
import { hashPassword, MIN_PASSWORD_LENGTH } from './lib/password.ts';

const HELP = `Usage: clovolio <command>

Commands:
  migrate                         Run database migrations
  reset-password <email>          Set a new random password and print it once
  reset-totp <email>              Turn off two-step login for a user who lost their codes
  create-user <email> --name <n> [--role viewer|owner]
                                  Add a member and print a one-time password
  seed-demo                       Fill an empty household with generic demo data
  backup [--out <file>] [--plain] Write a backup; encrypted with CLOVOLIO_BACKUP_PASSPHRASE
                                  unless --plain
  restore <file> [--mode merge|replace]
                                  Restore a backup (CLOVOLIO_BACKUP_PASSPHRASE if encrypted)
`;

const newPassword = () => randomBytes(12).toString('base64url');

export async function run(argv: string[], env = process.env, out = console): Promise<number> {
  const { positionals, values } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      name: { type: 'string' },
      role: { type: 'string' },
      out: { type: 'string' },
      mode: { type: 'string' },
      plain: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [cmd, arg] = positionals;
  if (!cmd || values.help) {
    out.log(HELP);
    return cmd ? 0 : 1;
  }
  let config;
  try {
    // The CLI does not sign cookies; allow running it without SESSION_SECRET.
    config = loadConfig({ SESSION_SECRET: 'cli-does-not-use-session-secret-xx', ...env });
  } catch (e) {
    if (e instanceof ConfigError) {
      out.error(e.message);
      return 1;
    }
    throw e;
  }
  const { db, close } = connect(config.databaseUrl);
  try {
    await migrateToLatest(db);
    switch (cmd) {
      case 'migrate':
        out.log('Migrations are up to date.');
        return 0;
      case 'reset-password': {
        if (!arg) throw new Error('Usage: clovolio reset-password <email>');
        const user = await db
          .selectFrom('users')
          .select(['id', 'household_id'])
          .where('email', '=', arg.trim().toLowerCase())
          .executeTakeFirst();
        if (!user) throw new Error(`No user with email ${arg}`);
        const pw = newPassword();
        const h = await hashPassword(pw);
        await db
          .updateTable('users')
          .set({ password_hash: h.hash, password_params: h.params, updated_at: nowIso() })
          .where('id', '=', user.id)
          .execute();
        await db.deleteFrom('sessions').where('user_id', '=', user.id).execute();
        await db
          .insertInto('audit_log')
          .values({
            id: newId(),
            household_id: user.household_id,
            user_id: user.id,
            action: 'password.reset_cli',
            meta: null,
            created_at: nowIso(),
          })
          .execute();
        out.log(
          `New password for ${arg}: ${pw}\nShare it privately; they can change it in Settings.`,
        );
        return 0;
      }
      case 'reset-totp': {
        if (!arg) throw new Error('Usage: clovolio reset-totp <email>');
        const user = await db
          .selectFrom('users')
          .select(['id', 'household_id'])
          .where('email', '=', arg.trim().toLowerCase())
          .executeTakeFirst();
        if (!user) throw new Error(`No user with email ${arg}`);
        await db
          .updateTable('users')
          .set({ totp_secret_enc: null, updated_at: nowIso() })
          .where('id', '=', user.id)
          .execute();
        await db.deleteFrom('recovery_codes').where('user_id', '=', user.id).execute();
        await db.deleteFrom('sessions').where('user_id', '=', user.id).execute();
        await db
          .insertInto('audit_log')
          .values({
            id: newId(),
            household_id: user.household_id,
            user_id: user.id,
            action: 'totp.reset_cli',
            meta: null,
            created_at: nowIso(),
          })
          .execute();
        out.log(`Two-step login is off for ${arg}. They can turn it on again in Settings.`);
        return 0;
      }
      case 'create-user': {
        if (!arg || !values.name)
          throw new Error(
            'Usage: clovolio create-user <email> --name <name> [--role viewer|owner]',
          );
        const role = values.role ?? 'viewer';
        if (role !== 'viewer' && role !== 'owner')
          throw new Error('--role must be viewer or owner');
        const hh = await db
          .selectFrom('households')
          .select('id')
          .orderBy('created_at')
          .executeTakeFirst();
        if (!hh) throw new Error('Finish first-run setup in the browser first.');
        const pw = newPassword();
        if (pw.length < MIN_PASSWORD_LENGTH) throw new Error('generated password too short');
        const h = await hashPassword(pw);
        const now = nowIso();
        await db
          .insertInto('users')
          .values({
            id: newId(),
            household_id: hh.id,
            email: arg.trim().toLowerCase(),
            name: values.name,
            password_hash: h.hash,
            password_params: h.params,
            role,
            language: 'en',
            totp_secret_enc: null,
            last_login_at: null,
            created_at: now,
            updated_at: now,
          })
          .execute();
        out.log(`Created ${role} ${arg}. One-time password: ${pw}`);
        return 0;
      }
      case 'seed-demo': {
        const hh = await db
          .selectFrom('households')
          .select('id')
          .orderBy('created_at')
          .executeTakeFirst();
        if (!hh) throw new Error('Finish first-run setup in the browser first.');
        await seedDemo(db, hh.id, currentMonth(new Date(), config.tz));
        out.log('Demo data added.');
        return 0;
      }
      case 'backup':
      case 'restore': {
        const hh = await db
          .selectFrom('households')
          .select('id')
          .orderBy('created_at')
          .executeTakeFirst();
        if (!hh) throw new Error('Finish first-run setup in the browser first.');
        const owner = await db
          .selectFrom('users')
          .select('id')
          .where('household_id', '=', hh.id)
          .where('role', '=', 'owner')
          .executeTakeFirstOrThrow();
        const { buildApp } = await import('./app.ts');
        const app = await buildApp({
          config,
          db: { db, dialect: parseDatabaseUrl(config.databaseUrl).dialect, close: async () => {} },
          webRoot: null,
          logger: false,
        });
        try {
          const svc = backupService(app);
          const passphrase = env.CLOVOLIO_BACKUP_PASSPHRASE;
          if (cmd === 'backup') {
            if (!values.plain && !passphrase) {
              throw new Error(
                'Set CLOVOLIO_BACKUP_PASSPHRASE, or pass --plain for an unencrypted file.',
              );
            }
            const f = await svc.export(hh.id, owner.id, { encrypt: !values.plain, passphrase });
            const path = values.out ?? f.fileName;
            writeFileSync(path, f.content, { mode: 0o600 });
            out.log(`Wrote ${path}`);
          } else {
            if (!arg) throw new Error('Usage: clovolio restore <file> [--mode merge|replace]');
            const mode = values.mode ?? 'merge';
            if (mode !== 'merge' && mode !== 'replace')
              throw new Error('--mode must be merge or replace');
            await svc.restore(hh.id, owner.id, readFileSync(arg, 'utf8'), mode, passphrase);
            out.log(`Restored ${arg} (${mode}).`);
          }
          return 0;
        } finally {
          await app.close();
        }
      }
      default:
        out.error(`Unknown command: ${cmd}\n\n${HELP}`);
        return 1;
    }
  } catch (e) {
    out.error((e as Error).message);
    return 1;
  } finally {
    await close();
  }
}

if (import.meta.main) {
  process.exitCode = await run(process.argv.slice(2));
}
