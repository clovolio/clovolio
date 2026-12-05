/* eslint-disable @typescript-eslint/no-explicit-any */
import type { CreateTableBuilder, Kysely } from 'kysely';

// Portable schema: TEXT for ids, decimals, JSON and timestamps; INTEGER for booleans and counters.

function domain<T extends string>(t: CreateTableBuilder<T, any>) {
  return t
    .addColumn('household_id', 'text', (c) =>
      c.notNull().references('households.id').onDelete('cascade'),
    )
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('updated_at', 'text', (c) => c.notNull())
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1));
}

export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable('households')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('name', 'text', (c) => c.notNull())
    .addColumn('base_currency', 'text', (c) => c.notNull())
    .addColumn('created_at', 'text', (c) => c.notNull())
    .addColumn('updated_at', 'text', (c) => c.notNull())
    .addColumn('version', 'integer', (c) => c.notNull().defaultTo(1))
    .execute();

  await domain(
    db.schema
      .createTable('users')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('email', 'text', (c) => c.notNull().unique())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('password_hash', 'text', (c) => c.notNull())
      .addColumn('password_params', 'text', (c) => c.notNull())
      .addColumn('role', 'text', (c) => c.notNull())
      .addColumn('language', 'text', (c) => c.notNull())
      .addColumn('totp_secret_enc', 'text')
      .addColumn('last_login_at', 'text'),
  ).execute();

  await db.schema
    .createTable('recovery_codes')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('code_hash', 'text', (c) => c.notNull())
    .addColumn('used_at', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .execute();

  await db.schema
    .createTable('sessions')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('token_hash', 'text', (c) => c.notNull().unique())
    .addColumn('expires_at', 'text', (c) => c.notNull())
    .addColumn('user_agent', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .execute();

  await domain(
    db.schema
      .createTable('invites')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('email', 'text', (c) => c.notNull())
      .addColumn('role', 'text', (c) => c.notNull())
      .addColumn('token_hash', 'text', (c) => c.notNull().unique())
      .addColumn('expires_at', 'text', (c) => c.notNull())
      .addColumn('accepted_at', 'text'),
  ).execute();

  await domain(
    db.schema
      .createTable('platforms')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)),
  ).execute();

  await domain(
    db.schema
      .createTable('holdings')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('platform_id', 'text', (c) =>
        c.notNull().references('platforms.id').onDelete('cascade'),
      )
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('asset_class', 'text', (c) => c.notNull())
      .addColumn('unit', 'text', (c) => c.notNull())
      .addColumn('tag', 'text')
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('created_month', 'text', (c) => c.notNull()),
  ).execute();

  await domain(
    db.schema
      .createTable('checkins')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('month', 'text', (c) => c.notNull())
      .addColumn('note', 'text')
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('origin', 'text', (c) => c.notNull())
      .addColumn('saved_at', 'text'),
  )
    .addUniqueConstraint('checkins_household_month', ['household_id', 'month'])
    .execute();

  await domain(
    db.schema
      .createTable('checkin_values')
      .addColumn('checkin_id', 'text', (c) =>
        c.notNull().references('checkins.id').onDelete('cascade'),
      )
      .addColumn('holding_id', 'text', (c) =>
        c.notNull().references('holdings.id').onDelete('cascade'),
      )
      .addColumn('amount', 'text', (c) => c.notNull())
      .addPrimaryKeyConstraint('checkin_values_pk', ['checkin_id', 'holding_id']),
  ).execute();

  await domain(
    db.schema
      .createTable('checkin_rates')
      .addColumn('checkin_id', 'text', (c) =>
        c.notNull().references('checkins.id').onDelete('cascade'),
      )
      .addColumn('unit', 'text', (c) => c.notNull())
      .addColumn('usd_per_unit', 'text', (c) => c.notNull())
      .addColumn('source', 'text', (c) => c.notNull())
      .addPrimaryKeyConstraint('checkin_rates_pk', ['checkin_id', 'unit']),
  ).execute();

  await domain(
    db.schema
      .createTable('checkin_moves')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('checkin_id', 'text', (c) =>
        c.notNull().references('checkins.id').onDelete('cascade'),
      )
      .addColumn('holding_id', 'text', (c) =>
        c.notNull().references('holdings.id').onDelete('cascade'),
      )
      .addColumn('source', 'text', (c) => c.notNull())
      .addColumn('amount', 'text', (c) => c.notNull()),
  ).execute();

  await domain(
    db.schema
      .createTable('goals')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('measure', 'text', (c) => c.notNull())
      .addColumn('currency', 'text', (c) => c.notNull())
      .addColumn('amount', 'text', (c) => c.notNull())
      .addColumn('target_month', 'text')
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0))
      .addColumn('archived_at', 'text'),
  ).execute();

  await domain(
    db.schema
      .createTable('goal_classes')
      .addColumn('goal_id', 'text', (c) => c.notNull().references('goals.id').onDelete('cascade'))
      .addColumn('asset_class', 'text', (c) => c.notNull())
      .addPrimaryKeyConstraint('goal_classes_pk', ['goal_id', 'asset_class']),
  ).execute();

  await domain(
    db.schema
      .createTable('goal_history')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('goal_id', 'text', (c) => c.notNull().references('goals.id').onDelete('cascade'))
      .addColumn('month', 'text', (c) => c.notNull())
      .addColumn('field', 'text', (c) => c.notNull())
      .addColumn('old_value', 'text')
      .addColumn('new_value', 'text')
      .addColumn('reason', 'text'),
  ).execute();

  await domain(
    db.schema
      .createTable('goal_plans')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('goal_id', 'text', (c) => c.notNull().references('goals.id').onDelete('cascade'))
      .addColumn('month', 'text', (c) => c.notNull())
      .addColumn('option', 'text', (c) => c.notNull())
      .addColumn('months', 'integer')
      .addColumn('text', 'text', (c) => c.notNull())
      .addColumn('resolved_at', 'text'),
  ).execute();

  await domain(
    db.schema
      .createTable('notes')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('goal_id', 'text', (c) => c.references('goals.id').onDelete('set null'))
      .addColumn('month', 'text', (c) => c.notNull())
      .addColumn('kind', 'text', (c) => c.notNull())
      .addColumn('text', 'text', (c) => c.notNull()),
  ).execute();

  await domain(
    db.schema
      .createTable('life_events')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('month', 'text', (c) => c.notNull())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('category', 'text', (c) => c.notNull())
      .addColumn('amount', 'text', (c) => c.notNull())
      .addColumn('currency', 'text', (c) => c.notNull()),
  ).execute();

  await domain(
    db.schema
      .createTable('buys')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('what', 'text', (c) => c.notNull())
      .addColumn('amount', 'text', (c) => c.notNull())
      .addColumn('unit', 'text', (c) => c.notNull())
      .addColumn('pays_from', 'text', (c) => c.notNull())
      .addColumn('status', 'text', (c) => c.notNull())
      .addColumn('cooling_until', 'text'),
  ).execute();

  await domain(
    db.schema
      .createTable('display_currencies')
      .addColumn('code', 'text', (c) => c.notNull())
      .addColumn('sort', 'integer', (c) => c.notNull().defaultTo(0)),
  )
    .addPrimaryKeyConstraint('display_currencies_pk', ['household_id', 'code'])
    .execute();

  await domain(
    db.schema
      .createTable('household_settings')
      .addColumn('key', 'text', (c) => c.notNull())
      .addColumn('value', 'text', (c) => c.notNull()),
  )
    .addPrimaryKeyConstraint('household_settings_pk', ['household_id', 'key'])
    .execute();

  await domain(
    db.schema
      .createTable('import_profiles')
      .addColumn('id', 'text', (c) => c.primaryKey())
      .addColumn('name', 'text', (c) => c.notNull())
      .addColumn('layout', 'text', (c) => c.notNull())
      .addColumn('mapping', 'text', (c) => c.notNull()),
  ).execute();

  await db.schema
    .createTable('price_cache')
    .addColumn('unit', 'text', (c) => c.primaryKey())
    .addColumn('usd_per_unit', 'text', (c) => c.notNull())
    .addColumn('source', 'text', (c) => c.notNull())
    .addColumn('fetched_at', 'text', (c) => c.notNull())
    .execute();

  await db.schema
    .createTable('push_subscriptions')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('user_id', 'text', (c) => c.notNull().references('users.id').onDelete('cascade'))
    .addColumn('endpoint', 'text', (c) => c.notNull().unique())
    .addColumn('keys', 'text', (c) => c.notNull())
    .addColumn('created_at', 'text', (c) => c.notNull())
    .execute();

  await db.schema
    .createTable('audit_log')
    .addColumn('id', 'text', (c) => c.primaryKey())
    .addColumn('household_id', 'text')
    .addColumn('user_id', 'text')
    .addColumn('action', 'text', (c) => c.notNull())
    .addColumn('meta', 'text')
    .addColumn('created_at', 'text', (c) => c.notNull())
    .execute();

  await db.schema
    .createTable('kv')
    .addColumn('key', 'text', (c) => c.primaryKey())
    .addColumn('value', 'text', (c) => c.notNull())
    .addColumn('updated_at', 'text', (c) => c.notNull())
    .execute();

  // Indexes (doc 06 §6). sessions.token_hash, users.email and (household_id, month) are unique above.
  await db.schema
    .createIndex('checkin_values_checkin')
    .on('checkin_values')
    .column('checkin_id')
    .execute();
  await db.schema.createIndex('holdings_platform').on('holdings').column('platform_id').execute();
  await db.schema.createIndex('goal_history_goal').on('goal_history').column('goal_id').execute();
  await db.schema
    .createIndex('platforms_household')
    .on('platforms')
    .column('household_id')
    .execute();
  await db.schema.createIndex('goals_household').on('goals').column('household_id').execute();
  await db.schema
    .createIndex('notes_household_month')
    .on('notes')
    .columns(['household_id', 'month'])
    .execute();
  await db.schema.createIndex('sessions_user').on('sessions').column('user_id').execute();
}

export async function down(db: Kysely<any>): Promise<void> {
  for (const t of [
    'kv',
    'audit_log',
    'push_subscriptions',
    'price_cache',
    'import_profiles',
    'household_settings',
    'display_currencies',
    'buys',
    'life_events',
    'notes',
    'goal_plans',
    'goal_history',
    'goal_classes',
    'goals',
    'checkin_moves',
    'checkin_rates',
    'checkin_values',
    'checkins',
    'holdings',
    'platforms',
    'invites',
    'sessions',
    'recovery_codes',
    'users',
    'households',
  ]) {
    await db.schema.dropTable(t).ifExists().execute();
  }
}
