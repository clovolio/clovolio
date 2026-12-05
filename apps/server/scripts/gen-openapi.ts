// Writes apps/server/openapi.json from the route schemas (used to generate the web client types).
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { buildApp } from '../src/app.ts';
import { loadConfig } from '../src/config.ts';

const config = loadConfig({
  SESSION_SECRET: 'openapi-generation-only-not-a-secret',
  DATABASE_URL: 'file::memory:',
  ENABLE_FEATURE_API_DOCS: 'true',
  LOG_LEVEL: 'silent',
});
const app = await buildApp({ config, webRoot: null });
await app.ready();
const spec = app.swagger();
writeFileSync(
  fileURLToPath(new URL('../openapi.json', import.meta.url)),
  JSON.stringify(spec, null, 2) + '\n',
);
await app.close();
console.log('wrote apps/server/openapi.json');
