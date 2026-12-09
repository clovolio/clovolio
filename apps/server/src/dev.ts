/**
 * Development entry (`pnpm dev`): loads the repository's `.env`, then starts the server.
 *
 * Loading it here instead of with `--env-file` matters for watch mode: Node also watches an env
 * file, and on Windows that means its whole folder (the repository root, with `node_modules` and
 * `.git`), so the server restarted whenever anything there was touched. Variables already set win
 * over the file (the Postgres dev launcher sets DATABASE_URL).
 */
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const envFile = fileURLToPath(new URL('../../../.env', import.meta.url));
if (existsSync(envFile)) process.loadEnvFile(envFile);
await import('./main.ts');
