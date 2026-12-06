// Fails when floating-point number parsing could touch money (prompt quality bar, doc 06 §6).
// parseFloat is banned outright. Number(), parseInt() and .toNumber() need a `// not money`
// comment on the same line (row counts from the database are allowed as they are).
// Amounts must go through @clovolio/core (decimal.js).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = join(import.meta.dirname, '..');
const DIRS = ['apps', 'packages', 'examples'];
const SKIP_DIRS = new Set([
  'node_modules',
  'dist',
  'coverage',
  'test',
  'tests',
  'paraglide',
  'test-results',
  'playwright-report',
]);
const SKIP_FILES = /(\.test\.ts|\.spec\.ts|schema\.d\.ts)$/;
// `Type.Number()` (TypeBox) and other `.Number(` member calls are not conversions.
const CONVERSION = /(?<![.\w])Number\(|parseInt\(|\.toNumber\(\)/;
const ALLOWED = [/not money/, /Number\(\w+\.num(Updated|Deleted|Inserted)Rows\)/];

const problems = [];
function walk(dir) {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) {
      if (!SKIP_DIRS.has(name)) walk(p);
    } else if (SKIP_FILES.test(name)) continue;
    else if (/\.(ts|svelte|mjs|js)$/.test(name)) check(p);
  }
}
function check(file) {
  readFileSync(file, 'utf8')
    .split('\n')
    .forEach((line, i) => {
      if (/parseFloat/.test(line)) problems.push(`${relative(ROOT, file)}:${i + 1}: parseFloat`);
      else if (CONVERSION.test(line) && !ALLOWED.some((r) => r.test(line))) {
        problems.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
      }
    });
}
for (const d of DIRS) walk(join(ROOT, d));
if (problems.length) {
  console.error(
    'Possible float math on money. Use @clovolio/core, or mark a non-money use with `// not money`:\n  ' +
      problems.join('\n  '),
  );
  process.exit(1);
}
console.log('check:money ok');
