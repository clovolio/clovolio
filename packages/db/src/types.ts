/**
 * Kysely table types for the core schema.
 * Conventions: ULID text ids; ISO-8601 UTC text timestamps; months 'YYYY-MM';
 * amounts and rates are decimal strings; booleans are 0/1 integers; JSON is text.
 */
import type { Generated } from 'kysely';

/** Columns every mutable domain row carries. */
interface Domain {
  household_id: string;
  created_at: string;
  updated_at: string;
  version: Generated<number>;
}

export interface HouseholdsTable {
  id: string;
  name: string;
  base_currency: string;
  created_at: string;
  updated_at: string;
  version: Generated<number>;
}

export interface UsersTable extends Domain {
  id: string;
  email: string;
  name: string;
  password_hash: string;
  password_params: string;
  role: 'owner' | 'viewer';
  language: string;
  totp_secret_enc: string | null;
  last_login_at: string | null;
}

export interface RecoveryCodesTable {
  id: string;
  user_id: string;
  code_hash: string;
  used_at: string | null;
  created_at: string;
}

export interface SessionsTable {
  id: string;
  user_id: string;
  token_hash: string;
  expires_at: string;
  user_agent: string | null;
  created_at: string;
}

export interface InvitesTable extends Domain {
  id: string;
  email: string;
  role: 'owner' | 'viewer';
  token_hash: string;
  expires_at: string;
  accepted_at: string | null;
}

export interface PlatformsTable extends Domain {
  id: string;
  name: string;
  kind: 'bank' | 'broker' | 'exchange' | 'wallet' | 'personal';
  source: string;
  status: 'open' | 'closed';
  sort: number;
}

export interface HoldingsTable extends Domain {
  id: string;
  platform_id: string;
  name: string;
  asset_class: string;
  unit: string;
  tag: string | null;
  status: 'open' | 'sold';
  created_month: string;
}

export interface CheckinsTable extends Domain {
  id: string;
  month: string;
  note: string | null;
  status: 'draft' | 'saved';
  origin: 'live' | 'backfilled' | 'imported';
  saved_at: string | null;
}

export interface CheckinValuesTable extends Domain {
  checkin_id: string;
  holding_id: string;
  amount: string;
}

export interface CheckinRatesTable extends Domain {
  checkin_id: string;
  unit: string;
  usd_per_unit: string;
  source: 'provider' | 'history' | 'manual';
}

export interface CheckinMovesTable extends Domain {
  id: string;
  checkin_id: string;
  holding_id: string;
  /** 'new_money' or a holding id. */
  source: string;
  amount: string;
}

export interface GoalsTable extends Domain {
  id: string;
  name: string;
  kind: 'floor' | 'target';
  measure: 'classes' | 'btc' | 'stable_usdt' | 'gold_oz';
  currency: string;
  amount: string;
  target_month: string | null;
  sort: number;
  archived_at: string | null;
}

export interface GoalClassesTable extends Domain {
  goal_id: string;
  asset_class: string;
}

export interface GoalHistoryTable extends Domain {
  id: string;
  goal_id: string;
  month: string;
  field: 'amount' | 'target_month' | 'classes';
  old_value: string | null;
  new_value: string | null;
  reason: string | null;
}

export interface GoalPlansTable extends Domain {
  id: string;
  goal_id: string;
  month: string;
  option: 'move' | 'save' | 'lower';
  months: number | null;
  text: string;
  resolved_at: string | null;
}

export interface NotesTable extends Domain {
  id: string;
  goal_id: string | null;
  month: string;
  kind: 'lesson' | 'note';
  text: string;
}

export interface LifeEventsTable extends Domain {
  id: string;
  month: string;
  name: string;
}

export interface AssetsTable extends Domain {
  id: string;
  name: string;
  kind: string;
  currency: string;
  rate_pct: string;
  acquired_month: string;
  sold_month: string | null;
  sort: Generated<number>;
}

export interface AssetValuesTable extends Domain {
  id: string;
  asset_id: string;
  month: string;
  value: string;
  source: 'purchase' | 'check' | 'typed';
}

export interface BuysTable extends Domain {
  id: string;
  what: string;
  amount: string;
  unit: string;
  pays_from: string;
  status: 'cooling' | 'bought' | 'cancelled' | 'logged';
  cooling_until: string | null;
}

export interface DisplayCurrenciesTable extends Domain {
  code: string;
  sort: number;
}

export interface HouseholdSettingsTable extends Domain {
  key: string;
  value: string;
}

export interface ImportProfilesTable extends Domain {
  id: string;
  name: string;
  layout: 'long' | 'wide';
  mapping: string;
}

export interface PriceCacheTable {
  unit: string;
  usd_per_unit: string;
  source: string;
  fetched_at: string;
}

export interface PushSubscriptionsTable {
  id: string;
  user_id: string;
  endpoint: string;
  keys: string;
  created_at: string;
}

export interface AuditLogTable {
  id: string;
  household_id: string | null;
  user_id: string | null;
  action: string;
  meta: string | null;
  created_at: string;
}

export interface AiSummariesTable extends Domain {
  month: string;
  language: string;
  text: string;
}

export interface KvTable {
  key: string;
  value: string;
  updated_at: string;
}

export interface Database {
  households: HouseholdsTable;
  users: UsersTable;
  recovery_codes: RecoveryCodesTable;
  sessions: SessionsTable;
  invites: InvitesTable;
  platforms: PlatformsTable;
  holdings: HoldingsTable;
  checkins: CheckinsTable;
  checkin_values: CheckinValuesTable;
  checkin_rates: CheckinRatesTable;
  checkin_moves: CheckinMovesTable;
  goals: GoalsTable;
  goal_classes: GoalClassesTable;
  goal_history: GoalHistoryTable;
  goal_plans: GoalPlansTable;
  notes: NotesTable;
  life_events: LifeEventsTable;
  assets: AssetsTable;
  asset_values: AssetValuesTable;
  buys: BuysTable;
  display_currencies: DisplayCurrenciesTable;
  household_settings: HouseholdSettingsTable;
  import_profiles: ImportProfilesTable;
  price_cache: PriceCacheTable;
  push_subscriptions: PushSubscriptionsTable;
  audit_log: AuditLogTable;
  ai_summaries: AiSummariesTable;
  kv: KvTable;
}
