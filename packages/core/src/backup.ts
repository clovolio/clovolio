/**
 * Backup file format `clovolio-backup` v1: validation and the merge plan.
 * Merge rule (ADR-0008): match by id, then by natural key; the newer `updated_at` wins.
 * Parents are planned before children so child references can be remapped to existing ids.
 */
import { isDecimalString } from './money.ts';
import { isMonth } from './months.ts';
import { fiatUnits } from './units.ts';

export const BACKUP_FORMAT = 'clovolio-backup';
export const BACKUP_VERSION = 1;

export const BACKUP_TABLES = [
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
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

export type Row = Record<string, unknown>;
export type BackupData = Record<BackupTable, Row[]>;

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  appVersion: string;
  exportedAt: string;
  baseCurrency: string;
  household: { name: string };
  /** Members without password hashes or any secret (informational; not restored). */
  members: { name: string; email: string; role: string; language: string }[];
  data: BackupData;
}

export const emptyBackupData = (): BackupData =>
  Object.fromEntries(BACKUP_TABLES.map((t) => [t, []])) as unknown as BackupData;

type Kind = 's' | 'sn' | 'i' | 'in' | 'd' | 'm' | 'mn';
const COMMON: Record<string, Kind> = { created_at: 's', updated_at: 's', version: 'i' };
export const TABLE_FIELDS: Record<BackupTable, Record<string, Kind>> = {
  platforms: { id: 's', name: 's', kind: 's', source: 's', status: 's', sort: 'i' },
  holdings: {
    id: 's',
    platform_id: 's',
    name: 's',
    asset_class: 's',
    unit: 's',
    tag: 'sn',
    status: 's',
    created_month: 'm',
  },
  checkins: { id: 's', month: 'm', note: 'sn', status: 's', origin: 's', saved_at: 'sn' },
  checkin_values: { checkin_id: 's', holding_id: 's', amount: 'd' },
  checkin_rates: { checkin_id: 's', unit: 's', usd_per_unit: 'd', source: 's' },
  checkin_moves: { id: 's', checkin_id: 's', holding_id: 's', source: 's', amount: 'd' },
  goals: {
    id: 's',
    name: 's',
    kind: 's',
    measure: 's',
    currency: 's',
    amount: 'd',
    target_month: 'mn',
    sort: 'i',
    archived_at: 'sn',
  },
  goal_classes: { goal_id: 's', asset_class: 's' },
  goal_history: {
    id: 's',
    goal_id: 's',
    month: 'm',
    field: 's',
    old_value: 'sn',
    new_value: 'sn',
    reason: 'sn',
  },
  goal_plans: {
    id: 's',
    goal_id: 's',
    month: 'm',
    option: 's',
    months: 'in',
    text: 's',
    resolved_at: 'sn',
  },
  notes: { id: 's', goal_id: 'sn', month: 'm', kind: 's', text: 's' },
  life_events: { id: 's', month: 'm', name: 's' },
  assets: {
    id: 's',
    name: 's',
    kind: 's',
    currency: 's',
    rate_pct: 'd',
    acquired_month: 'm',
    sold_month: 'mn',
    sort: 'i',
  },
  asset_values: { id: 's', asset_id: 's', month: 'm', value: 'd', source: 's' },
  buys: {
    id: 's',
    what: 's',
    amount: 'd',
    unit: 's',
    pays_from: 's',
    status: 's',
    cooling_until: 'sn',
  },
  display_currencies: { code: 's', sort: 'i' },
  household_settings: { key: 's', value: 's' },
  import_profiles: { id: 's', name: 's', layout: 's', mapping: 's' },
};

/** Columns that make a row unique within its table. */
const UNIQUE: Record<BackupTable, (r: Row) => string> = {
  platforms: (r) => String(r.id),
  holdings: (r) => String(r.id),
  checkins: (r) => `month:${String(r.month)}`,
  checkin_values: (r) => `${String(r.checkin_id)}|${String(r.holding_id)}`,
  checkin_rates: (r) => `${String(r.checkin_id)}|${String(r.unit)}`,
  checkin_moves: (r) => String(r.id),
  goals: (r) => String(r.id),
  goal_classes: (r) => `${String(r.goal_id)}|${String(r.asset_class)}`,
  goal_history: (r) => String(r.id),
  goal_plans: (r) => String(r.id),
  notes: (r) => String(r.id),
  life_events: (r) => String(r.id),
  assets: (r) => String(r.id),
  asset_values: (r) => `${String(r.asset_id)}|${String(r.month)}`,
  buys: (r) => String(r.id),
  display_currencies: (r) => String(r.code),
  household_settings: (r) => String(r.key),
  import_profiles: (r) => String(r.id),
};

const REFS: { table: BackupTable; field: string; to: BackupTable; nullable?: boolean }[] = [
  { table: 'holdings', field: 'platform_id', to: 'platforms' },
  { table: 'checkin_values', field: 'checkin_id', to: 'checkins' },
  { table: 'checkin_values', field: 'holding_id', to: 'holdings' },
  { table: 'checkin_rates', field: 'checkin_id', to: 'checkins' },
  { table: 'checkin_moves', field: 'checkin_id', to: 'checkins' },
  { table: 'checkin_moves', field: 'holding_id', to: 'holdings' },
  { table: 'goal_classes', field: 'goal_id', to: 'goals' },
  { table: 'goal_history', field: 'goal_id', to: 'goals' },
  { table: 'goal_plans', field: 'goal_id', to: 'goals' },
  { table: 'notes', field: 'goal_id', to: 'goals', nullable: true },
  { table: 'asset_values', field: 'asset_id', to: 'assets' },
];

export interface BackupError {
  code:
    | 'not_a_backup'
    | 'unsupported_version'
    | 'missing_table'
    | 'bad_value'
    | 'bad_reference'
    | 'duplicate'
    | 'too_many_rows';
  table?: string;
  row?: number;
  field?: string;
}

function okValue(kind: Kind, v: unknown): boolean {
  switch (kind) {
    case 's':
      return typeof v === 'string';
    case 'sn':
      return v === null || typeof v === 'string';
    case 'i':
      return Number.isInteger(v);
    case 'in':
      return v === null || Number.isInteger(v);
    case 'd':
      return typeof v === 'string' && isDecimalString(v);
    case 'm':
      return typeof v === 'string' && isMonth(v);
    case 'mn':
      return v === null || (typeof v === 'string' && isMonth(v));
  }
}

/**
 * Check format, version, every table, every value, references and duplicates, and row limits.
 * Returns a cleaned file with only the known columns (unknown fields are dropped).
 */
export function validateBackup(
  input: unknown,
  limits: { maxRows?: number } = {},
):
  | { ok: true; file: BackupFile; counts: Record<BackupTable, number> }
  | { ok: false; errors: BackupError[] } {
  const maxRows = limits.maxRows ?? 100_000;
  if (!input || typeof input !== 'object' || (input as Row).format !== BACKUP_FORMAT)
    return { ok: false, errors: [{ code: 'not_a_backup' }] };
  const f = input as Row;
  if (f.version !== BACKUP_VERSION) return { ok: false, errors: [{ code: 'unsupported_version' }] };
  if (typeof f.baseCurrency !== 'string' || !fiatUnits().includes(f.baseCurrency))
    return { ok: false, errors: [{ code: 'bad_value', field: 'baseCurrency' }] };
  const data = (f.data ?? {}) as Record<string, unknown>;
  const errors: BackupError[] = [];
  for (const t of BACKUP_TABLES)
    if (!Array.isArray(data[t])) errors.push({ code: 'missing_table', table: t });
  if (errors.length) return { ok: false, errors };
  const total = BACKUP_TABLES.reduce((n, t) => n + (data[t] as unknown[]).length, 0);
  if (total > maxRows) return { ok: false, errors: [{ code: 'too_many_rows' }] };

  const clean = emptyBackupData();
  for (const t of BACKUP_TABLES) {
    const fields = { ...TABLE_FIELDS[t], ...COMMON };
    const seen = new Set<string>();
    (data[t] as unknown[]).forEach((raw, i) => {
      if (!raw || typeof raw !== 'object') {
        errors.push({ code: 'bad_value', table: t, row: i });
        return;
      }
      const r = raw as Row;
      const row: Row = {};
      for (const [k, kind] of Object.entries(fields)) {
        if (!okValue(kind, r[k])) {
          errors.push({ code: 'bad_value', table: t, row: i, field: k });
          return;
        }
        row[k] = r[k];
      }
      const key = UNIQUE[t](row);
      if (seen.has(key)) {
        errors.push({ code: 'duplicate', table: t, row: i });
        return;
      }
      seen.add(key);
      clean[t].push(row);
    });
  }
  for (const ref of REFS) {
    const ids = new Set(clean[ref.to].map((r) => String(r.id)));
    clean[ref.table].forEach((r, i) => {
      const v = r[ref.field];
      if (v === null && ref.nullable) return;
      if (!ids.has(String(v)))
        errors.push({ code: 'bad_reference', table: ref.table, row: i, field: ref.field });
    });
  }
  if (errors.length) return { ok: false, errors };
  const household = (f.household ?? {}) as Row;
  return {
    ok: true,
    counts: Object.fromEntries(BACKUP_TABLES.map((t) => [t, clean[t].length])) as Record<
      BackupTable,
      number
    >,
    file: {
      format: BACKUP_FORMAT,
      version: BACKUP_VERSION,
      appVersion: String(f.appVersion ?? ''),
      exportedAt: String(f.exportedAt ?? ''),
      baseCurrency: String(f.baseCurrency ?? ''),
      household: { name: String(household.name ?? '') },
      members: [],
      data: clean,
    },
  };
}

type Parent =
  | 'platforms'
  | 'holdings'
  | 'checkins'
  | 'goals'
  | 'goal_history'
  | 'goal_plans'
  | 'notes'
  | 'life_events'
  | 'assets'
  | 'asset_values'
  | 'buys'
  | 'display_currencies'
  | 'household_settings'
  | 'import_profiles';
type Child = 'checkin_values' | 'checkin_rates' | 'checkin_moves' | 'goal_classes';
export const PARENT_TABLES: readonly Parent[] = [
  'platforms',
  'holdings',
  'checkins',
  'goals',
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
export const CHILD_TABLES: readonly Child[] = [
  'checkin_values',
  'checkin_rates',
  'checkin_moves',
  'goal_classes',
];

export interface MergePlan {
  insert: Record<Parent, Row[]>;
  update: Record<Parent, Row[]>;
  /** Child rows to write for parents that were inserted or updated (refs remapped). */
  children: Record<Child, Row[]>;
  /** Existing parents whose children are replaced by the incoming ones. */
  replaceChildren: { checkins: string[]; goals: string[] };
  summary: Record<BackupTable, { incoming: number; new: number; updated: number; kept: number }>;
}

/** The plan for restoring `incoming` into `current` in merge mode. */
export function planMerge(current: BackupData, incoming: BackupData): MergePlan {
  const plan: MergePlan = {
    insert: Object.fromEntries(PARENT_TABLES.map((t) => [t, []])) as unknown as MergePlan['insert'],
    update: Object.fromEntries(PARENT_TABLES.map((t) => [t, []])) as unknown as MergePlan['update'],
    children: Object.fromEntries(
      CHILD_TABLES.map((t) => [t, []]),
    ) as unknown as MergePlan['children'],
    replaceChildren: { checkins: [], goals: [] },
    summary: Object.fromEntries(
      BACKUP_TABLES.map((t) => [t, { incoming: incoming[t].length, new: 0, updated: 0, kept: 0 }]),
    ) as MergePlan['summary'],
  };
  const idMap: Record<string, Map<string, string>> = {};
  const lower = (v: unknown) => String(v).trim().toLowerCase();
  const remap = (table: string, id: unknown) =>
    id === null || id === undefined ? id : (idMap[table]?.get(String(id)) ?? id);

  const natural: Partial<Record<Parent, (r: Row) => string>> = {
    platforms: (r) => lower(r.name),
    holdings: (r) => `${String(r.platform_id)}|${lower(r.name)}`,
    checkins: (r) => String(r.month),
    goals: (r) => lower(r.name),
    life_events: (r) => `${String(r.month)}|${lower(r.name)}`,
    assets: (r) => lower(r.name),
    asset_values: (r) => `${String(r.asset_id)}|${String(r.month)}`,
    import_profiles: (r) => lower(r.name),
  };
  const keyed: Partial<Record<Parent, string>> = {
    display_currencies: 'code',
    household_settings: 'key',
  };
  const refsOf: Partial<Record<Parent, [string, string][]>> = {
    holdings: [['platform_id', 'platforms']],
    goal_history: [['goal_id', 'goals']],
    goal_plans: [['goal_id', 'goals']],
    notes: [['goal_id', 'goals']],
    asset_values: [['asset_id', 'assets']],
  };

  for (const t of PARENT_TABLES) {
    const map = new Map<string, string>();
    idMap[t] = map;
    const keyField = keyed[t] ?? 'id';
    const byKey = new Map(current[t].map((r) => [String(r[keyField]), r]));
    const byNatural = natural[t] ? new Map(current[t].map((r) => [natural[t]!(r), r])) : null;
    for (const raw of incoming[t]) {
      const r: Row = { ...raw };
      for (const [field, to] of refsOf[t] ?? []) r[field] = remap(to, r[field]);
      const match = byKey.get(String(r[keyField])) ?? byNatural?.get(natural[t]!(r));
      if (keyField === 'id') map.set(String(raw.id), match ? String(match.id) : String(raw.id));
      if (!match) {
        plan.insert[t].push(r);
        plan.summary[t].new++;
        if (t === 'checkins' || t === 'goals') plan.replaceChildren[t].push(String(r.id));
      } else if (String(r.updated_at) > String(match.updated_at)) {
        if (keyField === 'id') r.id = match.id;
        plan.update[t].push(r);
        plan.summary[t].updated++;
        if (t === 'checkins' || t === 'goals') plan.replaceChildren[t].push(String(match.id));
      } else {
        plan.summary[t].kept++;
      }
    }
  }

  const writeChildrenOf = {
    checkins: new Set(plan.replaceChildren.checkins),
    goals: new Set(plan.replaceChildren.goals),
  };
  const childSpec: Record<
    Child,
    { parent: 'checkins' | 'goals'; parentField: string; refs: [string, string][] }
  > = {
    checkin_values: {
      parent: 'checkins',
      parentField: 'checkin_id',
      refs: [['holding_id', 'holdings']],
    },
    checkin_rates: { parent: 'checkins', parentField: 'checkin_id', refs: [] },
    checkin_moves: {
      parent: 'checkins',
      parentField: 'checkin_id',
      refs: [
        ['holding_id', 'holdings'],
        ['source', 'holdings'],
      ],
    },
    goal_classes: { parent: 'goals', parentField: 'goal_id', refs: [] },
  };
  for (const t of CHILD_TABLES) {
    const s = childSpec[t];
    for (const raw of incoming[t]) {
      const parentId = String(remap(s.parent, raw[s.parentField]));
      if (!writeChildrenOf[s.parent].has(parentId)) {
        plan.summary[t].kept++;
        continue;
      }
      const r: Row = { ...raw, [s.parentField]: parentId };
      for (const [field, to] of s.refs) r[field] = remap(to, r[field]);
      plan.children[t].push(r);
      plan.summary[t].new++;
    }
  }
  return plan;
}
