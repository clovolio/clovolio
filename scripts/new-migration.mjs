// Create a new core migration: pnpm db:migration:new <name>
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const name = process.argv[2];
if (!name || !/^[a-z0-9_]+$/.test(name)) {
  console.error('Usage: pnpm db:migration:new <snake_case_name>');
  process.exit(1);
}
const dir = join(import.meta.dirname, '..', 'packages', 'db', 'src', 'migrations');
const nums = readdirSync(dir)
  .map((f) => /^(\d{4})_/.exec(f)?.[1])
  .filter(Boolean)
  .map(Number);
const next = String(Math.max(0, ...nums) + 1).padStart(4, '0');
const id = `${next}_${name}`;
writeFileSync(
  join(dir, `${id}.ts`),
  `/* eslint-disable @typescript-eslint/no-explicit-any */
import type { Kysely } from 'kysely';

// Portable SQL only: TEXT for decimals, JSON and timestamps; INTEGER for booleans.
export async function up(db: Kysely<any>): Promise<void> {
  void db;
}
`,
);
const indexPath = join(dir, 'index.ts');
let index = readFileSync(indexPath, 'utf8');
index = index.replace(
  /(import \* as m\d{4} from '.\/[^']+';\n)(?![\s\S]*import \* as)/,
  `$1import * as m${next} from './${id}.ts';\n`,
);
index = index.replace(/\n};\s*$/, `\n  '${id}': m${next},\n};\n`);
writeFileSync(indexPath, index);
console.log(`Created packages/db/src/migrations/${id}.ts`);
