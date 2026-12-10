/**
 * Spreadsheet import. Stateless: the client sends the sheet rows and the mapping
 * with every call. Commit runs in one transaction and creates `imported` check-ins.
 */
import type { FastifyInstance } from 'fastify';
import readXlsxFile from 'read-excel-file/node';
import {
  type Cell,
  type ImportMapping,
  MissingRateError,
  type AssetClass,
  basePerUnit,
  compareMonths,
  convert,
  currentMonth,
  dec,
  getUnit,
  parseDelimited,
  parseSheet,
  requiredRateUnits,
  roundTo,
  sum,
  usdPerBaseFromUsd,
  usdPerUnitFromBase,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { AppError, badRequest } from '../../lib/errors.ts';
import { findHousehold } from '../auth/repo.ts';
import { listHoldings, listPlatforms } from '../platforms/repo.ts';
import { clearTotalsCache } from '../timeline/totals-cache.ts';

export const MAX_FILE_BYTES = 10 * 1024 * 1024;
export const MAX_ROWS = 100_000;

export type Rows = Cell[][];

function cellOf(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  return String(v);
}

function checkRows(rows: readonly unknown[][]) {
  if (rows.length > MAX_ROWS)
    throw badRequest('too_many_rows', `Up to ${MAX_ROWS} rows can be imported at once.`);
}

export async function parseUpload(
  input: { kind: 'xlsx'; data: string } | { kind: 'text'; text: string },
) {
  if (input.kind === 'text') {
    if (Buffer.byteLength(input.text) > MAX_FILE_BYTES)
      throw badRequest('file_too_large', 'Files up to 10 MB can be imported.');
    const rows = parseDelimited(input.text);
    checkRows(rows);
    return { sheets: [{ name: 'Pasted', rows: rows as Rows }] };
  }
  const buf = Buffer.from(input.data, 'base64');
  if (buf.length > MAX_FILE_BYTES)
    throw badRequest('file_too_large', 'Files up to 10 MB can be imported.');
  let sheets: { sheet: string; data: unknown[][] }[];
  try {
    sheets = (await readXlsxFile(buf)) as unknown as { sheet: string; data: unknown[][] }[];
  } catch {
    throw badRequest('unreadable_file', 'This file could not be read as an .xlsx spreadsheet.');
  }
  let total = 0;
  const out = sheets.map((s) => {
    total += s.data.length;
    return { name: s.sheet, rows: s.data.map((r) => r.map(cellOf)) };
  });
  if (total > MAX_ROWS)
    throw badRequest('too_many_rows', `Up to ${MAX_ROWS} rows can be imported at once.`);
  return { sheets: out };
}

export function importService(app: FastifyInstance) {
  const { db, clock, config, prices } = app.clovolio;

  function parse(rows: Rows, mapping: ImportMapping) {
    checkRows(rows);
    try {
      return parseSheet(rows, mapping);
    } catch (e) {
      throw badRequest('invalid_mapping', (e as Error).message);
    }
  }

  async function context(householdId: string) {
    const [hh, plats, holdings, existing] = await Promise.all([
      findHousehold(db, householdId),
      listPlatforms(db, householdId),
      listHoldings(db, householdId),
      db
        .selectFrom('checkins')
        .select(['month', 'status'])
        .where('household_id', '=', householdId)
        .execute(),
    ]);
    return {
      base: hh.base_currency,
      plats,
      holdings,
      existing: new Map(existing.map((c) => [c.month, c.status])),
    };
  }

  return {
    /** What would be created: months with totals, platforms/holdings new vs existing, unreadable rows. */
    async preview(householdId: string, rows: Rows, mapping: ImportMapping) {
      const r = parse(rows, mapping);
      const ctx = await context(householdId);
      const now = currentMonth(clock.now(), config.tz);
      const unitOf = new Map<string, string>();
      for (const p of r.platforms)
        for (const h of p.holdings)
          unitOf.set(`${p.name.toLowerCase()}|${h.name.toLowerCase()}`, h.unit);
      const platNames = new Map(ctx.plats.map((p) => [p.name.toLowerCase(), p]));
      const cache = await prices.cachedRates();
      const allUnits = [...new Set([...unitOf.values(), ctx.base])];
      // Each month's own rates from history, shown (and editable) per month in the wizard.
      const monthRates = new Map<string, { unit: string; value: string | null }[]>();
      const run = await prices.prefetchHistory(
        r.months.filter((m) => compareMonths(m.month, now) <= 0).map((m) => m.month),
        allUnits,
      );
      for (const m of r.months) {
        const units = [
          ...new Set(
            m.values.map((v) =>
              unitOf.get(`${v.platform.toLowerCase()}|${v.holding.toLowerCase()}`)!,
            ),
          ),
        ];
        const shown = requiredRateUnits(units, ctx.base).filter((u) => u !== ctx.base);
        if (compareMonths(m.month, now) > 0 || !shown.length) {
          monthRates.set(m.month, []);
          continue;
        }
        const h = await prices.history(m.month, allUnits, run);
        const usdPerBase = ctx.base === 'USD' ? '1' : h.rates[ctx.base];
        const list = ctx.base === 'USD' ? shown : ['USD', ...shown];
        monthRates.set(
          m.month,
          list.map((u) => {
            const usd = u === 'USD' ? '1' : h.rates[u];
            return { unit: u, value: usd && usdPerBase ? basePerUnit(usd, usdPerBase) : null };
          }),
        );
      }
      return {
        baseCurrency: ctx.base,
        /** Whether coin rates can come from history at all (a CoinGecko key or another provider). */
        coinHistory: prices.cryptoEnabled,
        months: r.months.map((m) => {
          const units = [
            ...new Set(
              m.values.map((v) =>
                unitOf.get(`${v.platform.toLowerCase()}|${v.holding.toLowerCase()}`)!,
              ),
            ),
          ];
          let total: string | null = null;
          try {
            // A rough total with today's rates; the commit uses that month's rates.
            total = sum(
              m.values.map((v) =>
                convert(
                  v.amount,
                  unitOf.get(`${v.platform.toLowerCase()}|${v.holding.toLowerCase()}`)!,
                  ctx.base,
                  cache,
                ),
              ),
            );
          } catch (e) {
            if (!(e instanceof MissingRateError)) throw e;
          }
          return {
            month: m.month,
            values: m.values.length,
            note: m.note,
            total,
            future: compareMonths(m.month, now) > 0,
            existing: ctx.existing.get(m.month) ?? null,
            rateUnits: requiredRateUnits(units, ctx.base).filter((u) => u !== ctx.base),
            rates: monthRates.get(m.month) ?? [],
          };
        }),
        platforms: r.platforms.map((p) => {
          const existing = platNames.get(p.name.toLowerCase());
          return {
            name: p.name,
            exists: !!existing,
            holdings: p.holdings.map((h) => ({
              ...h,
              exists:
                !!existing &&
                ctx.holdings.some(
                  (x) =>
                    x.platform_id === existing.id && x.name.toLowerCase() === h.name.toLowerCase(),
                ),
            })),
          };
        }),
        errors: r.errors,
        rowsRead: r.rowsRead,
      };
    },

    /** Create platforms, holdings and imported check-ins in one transaction. */
    async commit(
      householdId: string,
      rows: Rows,
      mapping: ImportMapping,
      /** Rates typed in the wizard, per month: "1 UNIT = n BASE" (USD stands for the base's own rate). */
      opts: { overwrite: boolean; rates: Record<string, Record<string, string>> },
    ) {
      const r = parse(rows, mapping);
      const ctx = await context(householdId);
      const nowMonth = currentMonth(clock.now(), config.tz);
      const months = r.months.filter((m) => compareMonths(m.month, nowMonth) <= 0);
      const toImport = months.filter(
        (m) => opts.overwrite || ctx.existing.get(m.month) !== 'saved',
      );
      const skipped = months.filter((m) => !toImport.includes(m)).map((m) => m.month);
      const unitOf = new Map<string, string>();
      for (const p of r.platforms)
        for (const h of p.holdings)
          unitOf.set(`${p.name.toLowerCase()}|${h.name.toLowerCase()}`, h.unit);

      // Rates per month: what was typed for that month wins, then that month's history.
      const allUnits = [...new Set([...unitOf.values(), ctx.base])];
      const plan: {
        month: string;
        note: string | null;
        values: { key: string; amount: string }[];
        rates: Record<string, string>;
        sources: Record<string, 'history' | 'manual'>;
      }[] = [];
      const missing: Record<string, string[]> = {};
      // One range call per source (and coin) for all months, then each month reads its cache.
      const run = await prices.prefetchHistory(
        toImport.map((m) => m.month),
        allUnits,
      );
      for (const m of toImport) {
        const units = m.values
          .filter((v) => !dec(v.amount).isZero())
          .map((v) => unitOf.get(`${v.platform.toLowerCase()}|${v.holding.toLowerCase()}`)!);
        const need = requiredRateUnits(units, ctx.base);
        // A month held only in the base currency needs no rate for its total, but keeps the base
        // rate when one is found, as a check-in does, so it can be shown in other currencies.
        const keep = need.length || ctx.base === 'USD' ? need : [ctx.base];
        const history = keep.length
          ? await prices.history(m.month, allUnits, run)
          : { rates: {}, sources: {} };
        const typed = opts.rates[m.month] ?? {};
        const typedBase =
          ctx.base !== 'USD' && typed.USD ? usdPerBaseFromUsd(typed.USD) : undefined;
        const usdPerBase = ctx.base === 'USD' ? '1' : (typedBase ?? history.rates[ctx.base]);
        const rates: Record<string, string> = {};
        const sources: Record<string, 'history' | 'manual'> = {};
        for (const u of keep) {
          const manual =
            u === ctx.base
              ? typedBase
              : typed[u] && usdPerBase
                ? usdPerUnitFromBase(typed[u]!, usdPerBase)
                : undefined;
          if (manual) {
            rates[u] = manual;
            sources[u] = 'manual';
          } else if (history.rates[u]) {
            rates[u] = history.rates[u]!;
            sources[u] = 'history';
          }
        }
        const lacking = need.filter((u) => !rates[u]).map((u) => (u === ctx.base ? 'USD' : u));
        if (lacking.length) missing[m.month] = lacking;
        plan.push({
          month: m.month,
          note: m.note,
          values: m.values.map((v) => ({
            key: `${v.platform.toLowerCase()}|${v.holding.toLowerCase()}`,
            amount: v.amount,
          })),
          rates,
          sources,
        });
      }
      if (Object.keys(missing).length) {
        throw new AppError(
          400,
          'missing_rates',
          'Some months need rates that could not be found. Type them in and try again.',
          { months: missing },
        );
      }

      const now = nowIso();
      const common = { household_id: householdId, created_at: now, updated_at: now };
      let platformsCreated = 0;
      let holdingsCreated = 0;
      await db.transaction().execute(async (trx) => {
        const plats = new Map(ctx.plats.map((p) => [p.name.toLowerCase(), p.id]));
        const holdingIds = new Map<string, string>();
        for (const h of ctx.holdings) {
          const p = ctx.plats.find((x) => x.id === h.platform_id)!;
          holdingIds.set(`${p.name.toLowerCase()}|${h.name.toLowerCase()}`, h.id);
        }
        let sort = ctx.plats.reduce((mx, p) => Math.max(mx, p.sort), -1) + 1;
        const firstMonth = toImport[0]?.month ?? nowMonth;
        for (const p of r.platforms) {
          let pid = plats.get(p.name.toLowerCase());
          if (!pid) {
            pid = newId();
            await trx
              .insertInto('platforms')
              .values({
                ...common,
                id: pid,
                name: p.name,
                kind: 'bank',
                source: 'file',
                status: 'open',
                sort: sort++,
              })
              .execute();
            plats.set(p.name.toLowerCase(), pid);
            platformsCreated++;
          }
          for (const h of p.holdings) {
            const key = `${p.name.toLowerCase()}|${h.name.toLowerCase()}`;
            if (holdingIds.has(key)) continue;
            const hid = newId();
            await trx
              .insertInto('holdings')
              .values({
                ...common,
                id: hid,
                platform_id: pid,
                name: h.name,
                asset_class: h.assetClass as AssetClass,
                unit: h.unit,
                tag: null,
                status: 'open',
                created_month: firstMonth,
              })
              .execute();
            holdingIds.set(key, hid);
            holdingsCreated++;
          }
        }
        for (const m of plan) {
          const prior = await trx
            .selectFrom('checkins')
            .select('id')
            .where('household_id', '=', householdId)
            .where('month', '=', m.month)
            .executeTakeFirst();
          if (prior) await trx.deleteFrom('checkins').where('id', '=', prior.id).execute();
          const cid = newId();
          await trx
            .insertInto('checkins')
            .values({
              ...common,
              id: cid,
              month: m.month,
              note: m.note,
              status: 'saved',
              origin: 'imported',
              saved_at: now,
            })
            .execute();
          const values = m.values.map((v) => {
            const unit = unitOf.get(v.key)!;
            return {
              ...common,
              checkin_id: cid,
              holding_id: holdingIds.get(v.key)!,
              amount: roundTo(v.amount, getUnit(unit).decimals),
            };
          });
          if (values.length) await trx.insertInto('checkin_values').values(values).execute();
          const rates = Object.entries(m.rates);
          if (rates.length) {
            await trx
              .insertInto('checkin_rates')
              .values(
                rates.map(([unit, usd_per_unit]) => ({
                  ...common,
                  checkin_id: cid,
                  unit,
                  usd_per_unit,
                  source: m.sources[unit]!,
                })),
              )
              .execute();
          }
        }
      });
      clearTotalsCache(app.clovolio.db);
      await app.clovolio.audit({
        householdId,
        userId: null,
        action: 'import.commit',
        meta: { months: plan.length, skipped: skipped.length },
      });
      return { imported: plan.map((m) => m.month), skipped, platformsCreated, holdingsCreated };
    },
  };
}
