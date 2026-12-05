// Core migrations, in order. Generated entries are appended by `pnpm db:migration:new`.
// Released migrations are never edited.
import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_initial.ts';

export const coreMigrations: Record<string, Migration> = {
  '0001_initial': m0001,
};
