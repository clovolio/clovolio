// Downstream entry point: the same buildApp as upstream, plus the hello plugin and feature.
import { fileURLToPath } from 'node:url';
import { connect, migrateToLatest } from '@clovolio/db';
import { buildApp, loadConfig } from '@clovolio/server';
import { helloOptions } from './hello.ts';

const config = loadConfig();
const db = connect(config.databaseUrl);
await migrateToLatest(db.db);
const app = await buildApp({
  config,
  db,
  webRoot: fileURLToPath(new URL('../web/dist', import.meta.url)),
  ...helloOptions,
});
await app.listen({ host: config.host, port: config.port });
