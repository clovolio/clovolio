import type { FastifyInstance } from 'fastify';
import {
  type AssetClass,
  MissingRateError,
  convert,
  currentMonth,
  isUnitCode,
  suggestClass,
} from '@clovolio/core';
import { newId, nowIso } from '@clovolio/db';
import { badRequest, conflict, notFound } from '../../lib/errors.ts';
import { latestSaved } from '../checkins/repo.ts';
import { findHousehold } from '../auth/repo.ts';
import * as repo from './repo.ts';

export type PlatformKind = 'bank' | 'broker' | 'exchange' | 'wallet' | 'personal';

function safeConvert(
  amount: string,
  from: string,
  to: string,
  rates: Record<string, string>,
): string | null {
  try {
    return convert(amount, from, to, rates);
  } catch (e) {
    if (e instanceof MissingRateError) return null;
    throw e;
  }
}

export function platformService(app: FastifyInstance) {
  const { db, clock, config, ext } = app.clovolio;

  return {
    /** Platforms with holdings and their amounts in the latest saved check-in. */
    async list(householdId: string) {
      const [platforms, holdings, latest, hh] = await Promise.all([
        repo.listPlatforms(db, householdId),
        repo.listHoldings(db, householdId),
        latestSaved(db, householdId, 1),
        findHousehold(db, householdId),
      ]);
      const snap = latest[0] ?? null;
      const base = hh.base_currency;
      return {
        baseCurrency: base,
        latestMonth: snap?.month ?? null,
        items: platforms.map((p) => ({
          id: p.id,
          name: p.name,
          kind: p.kind,
          source: p.source,
          status: p.status,
          sort: p.sort,
          version: p.version,
          holdings: holdings
            .filter((h) => h.platform_id === p.id)
            .map((h) => {
              const amount = snap?.values[h.id] ?? null;
              return {
                id: h.id,
                platformId: h.platform_id,
                name: h.name,
                assetClass: h.asset_class as AssetClass,
                unit: h.unit,
                tag: h.tag,
                status: h.status,
                createdMonth: h.created_month,
                version: h.version,
                amount,
                baseValue:
                  amount === null || !snap ? null : safeConvert(amount, h.unit, base, snap.rates),
              };
            }),
        })),
      };
    },

    async create(
      householdId: string,
      input: { name: string; kind: PlatformKind; source?: string | undefined },
    ) {
      const source = input.source ?? 'manual';
      if (!ext.platformSources.some((s) => s.id === source)) {
        throw badRequest('unknown_source', `Unknown platform source: ${source}`);
      }
      const now = nowIso();
      const id = newId();
      await repo.insertPlatform(db, {
        id,
        household_id: householdId,
        name: input.name.trim(),
        kind: input.kind,
        source,
        status: 'open',
        sort: await repo.nextPlatformSort(db, householdId),
        created_at: now,
        updated_at: now,
      });
      return id;
    },

    async update(
      householdId: string,
      id: string,
      input: {
        version: number;
        name?: string | undefined;
        kind?: PlatformKind | undefined;
        status?: 'open' | 'closed' | undefined;
      },
    ) {
      const p = await repo.findPlatform(db, householdId, id);
      if (!p) throw notFound('Platform');
      const patch = {
        updated_at: nowIso(),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.kind !== undefined ? { kind: input.kind } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      };
      if (!(await repo.updatePlatform(db, householdId, id, input.version, patch))) throw conflict();
    },

    async addHolding(
      householdId: string,
      platformId: string,
      input: {
        name: string;
        unit: string;
        assetClass?: AssetClass | undefined;
        tag?: string | null | undefined;
      },
    ) {
      const p = await repo.findPlatform(db, householdId, platformId);
      if (!p) throw notFound('Platform');
      if (p.status !== 'open')
        throw badRequest('platform_closed', 'Reopen the platform before adding holdings.');
      if (!isUnitCode(input.unit)) throw badRequest('unknown_unit', `Unknown unit: ${input.unit}`);
      const now = nowIso();
      const id = newId();
      await repo.insertHolding(db, {
        id,
        household_id: householdId,
        platform_id: platformId,
        name: input.name.trim(),
        asset_class: input.assetClass ?? suggestClass(input.unit),
        unit: input.unit,
        tag: input.tag?.trim() || null,
        status: 'open',
        created_month: currentMonth(clock.now(), config.tz),
        created_at: now,
        updated_at: now,
      });
      return id;
    },

    async updateHolding(
      householdId: string,
      id: string,
      input: {
        version: number;
        name?: string | undefined;
        assetClass?: AssetClass | undefined;
        status?: 'open' | 'sold' | undefined;
        tag?: string | null | undefined;
      },
    ) {
      const h = await repo.findHolding(db, householdId, id);
      if (!h) throw notFound('Holding');
      const patch = {
        updated_at: nowIso(),
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.assetClass !== undefined ? { asset_class: input.assetClass } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
        ...(input.tag !== undefined ? { tag: input.tag?.trim() || null } : {}),
      };
      if (!(await repo.updateHolding(db, householdId, id, input.version, patch))) throw conflict();
    },
  };
}
