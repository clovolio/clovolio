/**
 * Generic demo data (like the prototype's), never real data. Used by `clovolio seed-demo`.
 * Creates platforms, holdings, four saved months before the current one, and three goals.
 */
import type { Kysely } from 'kysely';
import { type AssetClass, addMonths, usdPerBaseFromUsd, usdPerUnitFromBase } from '@clovolio/core';
import { type Database, newId, nowIso } from '@clovolio/db';

// Sample rates in IDR (1 unit = n IDR).
const IDR_RATES: Record<string, string> = {
  USD: '16500',
  USDT: '16480',
  BTC: '1500000000',
  PAXG: '70000000',
};

const PLATFORMS: { key: string; name: string; kind: Database['platforms']['kind'] }[] = [
  { key: 'bca', name: 'BCA', kind: 'bank' },
  { key: 'jago', name: 'Jago', kind: 'bank' },
  { key: 'pluang', name: 'Pluang', kind: 'broker' },
  { key: 'binance', name: 'Binance', kind: 'exchange' },
  { key: 'wallet', name: 'Hardware wallet', kind: 'wallet' },
  { key: 'personal', name: 'Personal', kind: 'personal' },
];

const HOLDINGS: {
  key: string;
  p: string;
  name: string;
  cls: AssetClass;
  unit: string;
  tag?: string;
}[] = [
  { key: 'bca', p: 'bca', name: 'Tahapan savings', cls: 'cash', unit: 'IDR' },
  { key: 'jago', p: 'jago', name: 'Main pocket', cls: 'cash', unit: 'IDR' },
  { key: 'pl-us', p: 'pluang', name: 'US stocks', cls: 'stocks', unit: 'IDR' },
  { key: 'pl-gold', p: 'pluang', name: 'Pluang gold', cls: 'gold', unit: 'IDR' },
  { key: 'bn-usdt', p: 'binance', name: 'USDT', cls: 'stable', unit: 'USDT' },
  { key: 'bn-btc', p: 'binance', name: 'BTC', cls: 'crypto', unit: 'BTC' },
  { key: 'bn-paxg', p: 'binance', name: 'PAXG', cls: 'gold', unit: 'PAXG' },
  {
    key: 'bn-nvda',
    p: 'binance',
    name: 'NVDA (tokenized)',
    cls: 'stocks',
    unit: 'USD',
    tag: 'tokenized',
  },
  { key: 'wal-btc', p: 'wallet', name: 'BTC', cls: 'crypto', unit: 'BTC' },
  { key: 'recv', p: 'personal', name: 'Loans to family', cls: 'receivables', unit: 'IDR' },
];

const MONTHS: Record<string, string>[] = [
  {
    bca: '22000000',
    jago: '15000000',
    'pl-us': '5000000',
    'pl-gold': '4000000',
    'bn-usdt': '1000',
    'bn-btc': '0.01',
    'bn-paxg': '0.03',
    'bn-nvda': '0',
    'wal-btc': '0.02',
    recv: '2000000',
  },
  {
    bca: '25000000',
    jago: '17000000',
    'pl-us': '6000000',
    'pl-gold': '4000000',
    'bn-usdt': '1000',
    'bn-btc': '0.01',
    'bn-paxg': '0.04',
    'bn-nvda': '0',
    'wal-btc': '0.025',
    recv: '1500000',
  },
  {
    bca: '20000000',
    jago: '18000000',
    'pl-us': '6500000',
    'pl-gold': '4500000',
    'bn-usdt': '1000',
    'bn-btc': '0.01',
    'bn-paxg': '0.05',
    'bn-nvda': '250',
    'wal-btc': '0.03',
    recv: '1000000',
  },
  {
    bca: '26000000',
    jago: '18000000',
    'pl-us': '7000000',
    'pl-gold': '5000000',
    'bn-usdt': '1000',
    'bn-btc': '0.01',
    'bn-paxg': '0.05',
    'bn-nvda': '300',
    'wal-btc': '0.03',
    recv: '1000000',
  },
];

export async function seedDemo(
  db: Kysely<Database>,
  householdId: string,
  currentMonth: string,
): Promise<void> {
  const existing = await db
    .selectFrom('platforms')
    .select('id')
    .where('household_id', '=', householdId)
    .limit(1)
    .executeTakeFirst();
  if (existing)
    throw new Error('This household already has data; demo data is only added to an empty one.');
  const now = nowIso();
  const common = { household_id: householdId, created_at: now, updated_at: now };
  const usdPerIdr = usdPerBaseFromUsd(IDR_RATES.USD!);
  const rates: Record<string, string> = { IDR: usdPerIdr };
  for (const [u, idr] of Object.entries(IDR_RATES))
    if (u !== 'USD') rates[u] = usdPerUnitFromBase(idr, usdPerIdr);

  await db.transaction().execute(async (trx) => {
    const pid: Record<string, string> = {};
    for (const [i, p] of PLATFORMS.entries()) {
      pid[p.key] = newId();
      await trx
        .insertInto('platforms')
        .values({
          ...common,
          id: pid[p.key]!,
          name: p.name,
          kind: p.kind,
          source: 'manual',
          status: 'open',
          sort: i,
        })
        .execute();
    }
    const hid: Record<string, string> = {};
    const first = addMonths(currentMonth, -MONTHS.length);
    for (const h of HOLDINGS) {
      hid[h.key] = newId();
      await trx
        .insertInto('holdings')
        .values({
          ...common,
          id: hid[h.key]!,
          platform_id: pid[h.p]!,
          name: h.name,
          asset_class: h.cls,
          unit: h.unit,
          tag: h.tag ?? null,
          status: 'open',
          created_month: first,
        })
        .execute();
    }
    for (const [i, values] of MONTHS.entries()) {
      const id = newId();
      const month = addMonths(currentMonth, i - MONTHS.length);
      await trx
        .insertInto('checkins')
        .values({
          ...common,
          id,
          month,
          note: i === 2 ? 'Paid house roof stage' : null,
          status: 'saved',
          origin: 'live',
          saved_at: now,
        })
        .execute();
      await trx
        .insertInto('checkin_values')
        .values(
          Object.entries(values).map(([k, amount]) => ({
            ...common,
            checkin_id: id,
            holding_id: hid[k]!,
            amount,
          })),
        )
        .execute();
      await trx
        .insertInto('checkin_rates')
        .values(
          Object.entries(rates).map(([unit, usd_per_unit]) => ({
            ...common,
            checkin_id: id,
            unit,
            usd_per_unit,
            source: 'manual' as const,
          })),
        )
        .execute();
    }
    const goals = [
      {
        name: 'Cash floor',
        kind: 'floor' as const,
        measure: 'classes' as const,
        currency: 'IDR',
        amount: '40000000',
        classes: ['cash'],
      },
      {
        name: 'USD stablecoin',
        kind: 'floor' as const,
        measure: 'stable_usdt' as const,
        currency: 'USDT',
        amount: '2000',
        classes: [],
      },
      {
        name: 'Bitcoin stack',
        kind: 'target' as const,
        measure: 'btc' as const,
        currency: 'BTC',
        amount: '0.05',
        classes: [],
      },
    ];
    for (const [i, g] of goals.entries()) {
      const id = newId();
      await trx
        .insertInto('goals')
        .values({
          ...common,
          id,
          name: g.name,
          kind: g.kind,
          measure: g.measure,
          currency: g.currency,
          amount: g.amount,
          target_month: null,
          sort: i,
          archived_at: null,
        })
        .execute();
      for (const c of g.classes)
        await trx
          .insertInto('goal_classes')
          .values({ ...common, goal_id: id, asset_class: c })
          .execute();
    }
  });
}
