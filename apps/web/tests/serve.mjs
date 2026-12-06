// Starts the production server on a fresh SQLite file for e2e tests (web app must be built first).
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
const main = fileURLToPath(new URL('../../server/src/main.ts', import.meta.url));
const child = spawn(process.execPath, [main], {
  stdio: 'inherit',
  env: {
    ...process.env,
    DATABASE_URL: `file:${db}`,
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
