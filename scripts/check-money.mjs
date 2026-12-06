// Fails when floating-point number parsing could touch money (prompt quality bar, doc 06 §6).
// parseFloat is banned outright; Number()/parseInt/toNumber() are allowed only for the known
// non-money uses listed below. Amounts must go through @clovolio/core (decimal.js).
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
const ALLOWED = [
  /Number\(\w+\.numUpdatedRows\)/, // row counts
  /return v \? Number\.parseInt\(v, 10\) : 0;/, // CoinGecko call counter
  /users: Number\(users\.rows/, // member count
  /Number\.parseInt\(portRaw, 10\)/, // PORT
  /Number\(match\[[12]\]\)/, // month index
  /Number\(mo\) - 1/, // month name index
  /\.map\(\(x\) => Number\(x\)\)/, // date parts
  /p\.toNumber\(\)/, // integer percent for progress bars
];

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
      else if (
        /\bNumber\(|parseInt\(|toNumber\(\)/.test(line) &&
        !ALLOWED.some((r) => r.test(line))
      ) {
        problems.push(`${relative(ROOT, file)}:${i + 1}: ${line.trim()}`);
      }
    });
}
for (const d of DIRS) walk(join(ROOT, d));
if (problems.length) {
  console.error(
    'Possible float math on money. Use @clovolio/core instead, or allowlist a non-money use:\n  ' +
      problems.join('\n  '),
  );
  process.exit(1);
}
console.log('check:money ok');
