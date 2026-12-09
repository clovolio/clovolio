// Core migrations, in order. Generated entries are appended by `pnpm db:migration:new`.
// Released migrations are never edited.
import type { Migration } from 'kysely/migration';
import * as m0001 from './0001_initial.ts';
import * as m0002 from './0002_ai_summaries.ts';
import * as m0003 from './0003_assets.ts';
import * as m0004 from './0004_life_event_facts.ts';

export const coreMigrations: Record<string, Migration> = {
  '0001_initial': m0001,
  '0002_ai_summaries': m0002,
  '0003_assets': m0003,
  '0004_life_event_facts': m0004,
};
