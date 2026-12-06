// Core migrations, in order. Generated entries are appended by `pnpm db:migration:new`.
// Released migrations are never edited.
import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_initial.ts';
import * as m0002 from './0002_ai_summaries.ts';

export const coreMigrations: Record<string, Migration> = {
  '0001_initial': m0001,
  '0002_ai_summaries': m0002,
};
