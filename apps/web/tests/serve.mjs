// Starts the production server for e2e tests on a fresh SQLite file (web app must be built first).
// E2E_DATABASE_URL=postgres://... runs the suite on Postgres instead, in a fresh "e2e" schema.
import { existsSync, rmSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

if (!existsSync(fileURLToPath(new URL('../dist/index.html', import.meta.url)))) {
  console.error(
    'apps/web/dist is missing: run `pnpm build` (or `pnpm test:e2e`, which builds) first.',
  );
  process.exit(1);
}
const db = fileURLToPath(new URL('../test-results/e2e.db', import.meta.url));
for (const f of [db, `${db}-wal`, `${db}-shm`]) rmSync(f, { force: true });
let databaseUrl = `file:${db}`;
const pg = process.env.E2E_DATABASE_URL;
if (pg) {
  const { connect } = await import('../../../packages/db/src/index.ts');
  const admin = connect(pg);
  await admin.db.schema.dropSchema('e2e').ifExists().cascade().execute();
  await admin.db.schema.createSchema('e2e').execute();
  await admin.close();
  const u = new URL(pg);
  u.searchParams.set('options', '-c search_path=e2e');
  databaseUrl = u.toString();
}
const main = fileURLToPath(new URL('../../server/src/main.ts', import.meta.url));
const child = spawn(process.execPath, [main], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: databaseUrl,
    PORT: '3100',
    HOST: '127.0.0.1',
    ROOT_URL: 'http://localhost:3100',
    SESSION_SECRET: 'e2e-only-session-secret-0123456789abcdef',
    LOG_LEVEL: 'warn',
    FIAT_RATES_PROVIDER: 'none',
    // The suite loads many pages a minute from one IP.
    RATE_LIMIT_PER_MINUTE: '5000',
    NODE_ENV: 'production',
  },
});
process.on('SIGTERM', () => child.kill('SIGTERM'));
process.on('SIGINT', () => child.kill('SIGINT'));
child.on('exit', (code) => process.exit(code ?? 0));
