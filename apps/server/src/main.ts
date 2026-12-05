import { fileURLToPath } from 'node:url';
import { connect, migrateToLatest } from '@clovolio/db';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';

async function main() {
  let config;
  try {
    config = loadConfig();
  } catch (e) {
    if (e instanceof ConfigError) {
      console.error(e.message);
      process.exit(1);
    }
    throw e;
  }
  const webRoot = config.webRoot ?? fileURLToPath(new URL('../../web/dist', import.meta.url));
  const db = connect(config.databaseUrl);
  await migrateToLatest(db.db);
  const app = await buildApp({ config: { ...config, webRoot }, db });
  app.addHook('onClose', async () => db.close());
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  await app.listen({ host: config.host, port: config.port });
}

void main();
