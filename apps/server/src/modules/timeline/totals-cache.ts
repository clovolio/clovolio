/**
 * Liquid month totals kept in the server process, so the timeline does not recompute the whole
 * history on every request. A saved month's total is a function of its values and frozen rates
 * (identified by check-in id + version), the base currency, and how holdings are classified; the
 * key carries all of those. Restores can rewrite a month without changing its version, so they
 * (and imports) clear the cache as well.
 */
import type { Kysely } from 'kysely';
import type { Database } from '@clovolio/db';

const caches = new WeakMap<object, Map<string, string | null>>();

const forDb = (db: Kysely<Database>) => {
  let c = caches.get(db);
  if (!c) caches.set(db, (c = new Map()));
  return c;
};

export const totalsCache = forDb;

/** Forget every cached total for this database (after a restore or an import). */
export const clearTotalsCache = (db: Kysely<Database>): void => forDb(db).clear();
