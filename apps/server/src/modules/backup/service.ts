/**
 * Backup, restore and .xlsx export. Backups never contain password hashes, TOTP
 * secrets, sessions, invites, push subscriptions or server keys. Restore runs in one transaction.
 */
import type { FastifyInstance } from 'fastify';
import type { Kysely, Transaction } from 'kysely';
import writeXlsxFile from 'write-excel-file/node';
import {
  BACKUP_FORMAT,
  BACKUP_TABLES,
  BACKUP_VERSION,
  type BackupData,
  type BackupFile,
  type BackupTable,
  CHILD_TABLES,
  PARENT_TABLES,
  type Row,
  emptyBackupData,
  planMerge,
  validateBackup,
} from '@clovolio/core';
import type { Database } from '@clovolio/db';
import { clearTotalsCache } from '../timeline/totals-cache.ts';
import { AppError, badRequest } from '../../lib/errors.ts';
import {
  BadEnvelopeError,
  WrongPassphraseError,
  decryptBackup,
  encryptBackup,
  isEnvelope,
} from '../../lib/backup-crypto.ts';
import { findHousehold } from '../auth/repo.ts';

type Db = Kysely<Database> | Transaction<Database>;
export const MAX_BACKUP_BYTES = 10 * 1024 * 1024;
export const MIN_PASSPHRASE = 8;

/** Natural/primary key columns of tables that have no `id`. */
const KEY_COLUMNS: Partial<Record<BackupTable, string>> = {
  display_currencies: 'code',
  household_settings: 'key',
};

/** Insert order respects foreign keys. */
const INSERT_ORDER: BackupTable[] = [
  'platforms',
  'holdings',
  'checkins',
  'checkin_values',
  'checkin_rates',
  'checkin_moves',
  'goals',
  'goal_classes',
  'goal_history',
  'goal_plans',
  'notes',
  'life_events',
  'assets',
  'asset_values',
  'buys',
  'display_currencies',
  'household_settings',
  'import_profiles',
];

export async function exportData(db: Db, householdId: string): Promise<BackupData> {
  const out = emptyBackupData();
  for (const t of BACKUP_TABLES) {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const rows = (await (db as Kysely<any>)
      .selectFrom(t)
      .selectAll()
      .where('household_id', '=', householdId)
      .execute()) as Row[];
    out[t] = rows.map(({ household_id: _h, ...r }) => r);
  }
  return out;
}

export function backupService(app: FastifyInstance) {
  const { db, config, audit } = app.clovolio;

  async function buildFile(householdId: string): Promise<BackupFile> {
    const [hh, members, data] = await Promise.all([
      findHousehold(db, householdId),
      db
        .selectFrom('users')
        .select(['name', 'email', 'role', 'language'])
        .where('household_id', '=', householdId)
        .execute(),
      exportData(db, householdId),
    ]);
    return {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: config.version,
      exportedAt: new Date().toISOString(),
      baseCurrency: hh.base_currency,
      household: { name: hh.name },
      members,
      data,
    };
  }

  async function open(content: string, passphrase: string | undefined) {
    if (Buffer.byteLength(content) > MAX_BACKUP_BYTES)
      throw badRequest('file_too_large', 'Backups up to 10 MB can be restored.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(content);
    } catch {
      throw badRequest('not_a_backup', 'This is not a Clovolio backup file.');
    }
    const encrypted = isEnvelope(parsed);
    if (isEnvelope(parsed)) {
      if (!passphrase)
        throw new AppError(
          400,
          'passphrase_required',
          'This backup is protected. Enter its passphrase.',
        );
      try {
        parsed = JSON.parse(await decryptBackup(parsed, passphrase));
      } catch (e) {
        if (e instanceof BadEnvelopeError)
          throw badRequest('not_a_backup', 'This is not a Clovolio backup file.');
        if (e instanceof WrongPassphraseError)
          throw badRequest(
            'wrong_passphrase',
            'The passphrase is not right, or the file is damaged.',
          );
        throw e;
      }
    }
    const v = validateBackup(parsed);
    if (!v.ok)
      throw new AppError(400, v.errors[0]!.code, 'This backup did not pass the checks.', {
        errors: v.errors.slice(0, 50),
      });
    return { encrypted, file: v.file, counts: v.counts };
  }

  return {
    async export(
      householdId: string,
      userId: string,
      opts: { encrypt: boolean; passphrase?: string | undefined },
    ) {
      if (opts.encrypt && (opts.passphrase ?? '').length < MIN_PASSPHRASE) {
        throw badRequest(
          'weak_passphrase',
          `Use a passphrase of at least ${MIN_PASSPHRASE} characters.`,
        );
      }
      const file = await buildFile(householdId);
      const json = JSON.stringify(file);
      const date = file.exportedAt.slice(0, 10);
      await audit({
        householdId,
        userId,
        action: 'backup.export',
        meta: { encrypted: opts.encrypt },
      });
      if (!opts.encrypt) return { fileName: `clovolio-backup-${date}.json`, content: json };
      return {
        fileName: `clovolio-backup-${date}.json.enc`,
        content: JSON.stringify(await encryptBackup(json, opts.passphrase!)),
      };
    },

    /** Check a file and show per table what would be new, updated or kept (nothing is written). */
    async validate(householdId: string, content: string, passphrase?: string) {
      const { encrypted, file, counts } = await open(content, passphrase);
      const plan = planMerge(await exportData(db, householdId), file.data);
      return {
        encrypted,
        appVersion: file.appVersion,
        exportedAt: file.exportedAt,
        baseCurrency: file.baseCurrency,
        counts,
        summary: plan.summary,
      };
    },

    async restore(
      householdId: string,
      userId: string,
      content: string,
      mode: 'merge' | 'replace',
      passphrase?: string,
    ) {
      const { file } = await open(content, passphrase);
      const now = new Date().toISOString();
      await db.transaction().execute(async (trx) => {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const t = trx as unknown as Kysely<any>;
        const withHh = (r: Row) => ({ ...r, household_id: householdId });
        if (mode === 'replace') {
          // Summaries describe the old data; they are not in backups.
          await t.deleteFrom('ai_summaries').where('household_id', '=', householdId).execute();
          for (const table of [...INSERT_ORDER].reverse())
            await t.deleteFrom(table).where('household_id', '=', householdId).execute();
          for (const table of INSERT_ORDER) {
            const rows = file.data[table];
            for (let i = 0; i < rows.length; i += 200)
              await t
                .insertInto(table)
                .values(rows.slice(i, i + 200).map(withHh))
                .execute();
          }
          if (file.baseCurrency)
            await t
              .updateTable('households')
              .set({ base_currency: file.baseCurrency, updated_at: now })
              .where('id', '=', householdId)
              .execute();
          return;
        }
        const plan = planMerge(await exportData(trx, householdId), file.data);
        for (const table of PARENT_TABLES) {
          for (const r of plan.insert[table]) await t.insertInto(table).values(withHh(r)).execute();
          const key = KEY_COLUMNS[table] ?? 'id';
          for (const r of plan.update[table]) {
            const { [key]: k, ...rest } = r;
            await t
              .updateTable(table)
              .set(rest)
              .where('household_id', '=', householdId)
              .where(key, '=', k)
              .execute();
          }
          if (table === 'checkins' && plan.replaceChildren.checkins.length) {
            for (const child of ['checkin_values', 'checkin_rates', 'checkin_moves']) {
              await t
                .deleteFrom(child)
                .where('household_id', '=', householdId)
                .where('checkin_id', 'in', plan.replaceChildren.checkins)
                .execute();
            }
          }
          if (table === 'goals' && plan.replaceChildren.goals.length) {
            await t
              .deleteFrom('goal_classes')
              .where('household_id', '=', householdId)
              .where('goal_id', 'in', plan.replaceChildren.goals)
              .execute();
          }
        }
        for (const child of CHILD_TABLES) {
          const rows = plan.children[child];
          for (let i = 0; i < rows.length; i += 200)
            await t
              .insertInto(child)
              .values(rows.slice(i, i + 200).map(withHh))
              .execute();
        }
      });
      clearTotalsCache(db);
      await audit({ householdId, userId, action: 'backup.restore', meta: { mode } });
      return { ok: true as const, mode };
    },

    /** One-way spreadsheet export: one sheet per table. Amounts stay text, exact. */
    async xlsx(householdId: string): Promise<Buffer> {
      const data = await exportData(db, householdId);
      const sheets = BACKUP_TABLES.map((table) => {
        const rows = data[table];
        const cols = rows[0] ? Object.keys(rows[0]) : ['(empty)'];
        return {
          sheet: table,
          data: [
            cols.map((c) => ({ value: c, fontWeight: 'bold' as const })),
            ...rows.map((r) =>
              cols.map((c) => ({ value: r[c] === null || r[c] === undefined ? '' : String(r[c]) })),
            ),
          ],
        };
      });
      return Buffer.from(await writeXlsxFile(sheets as never).toBuffer());
    },
  };
}
