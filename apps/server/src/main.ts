import { fileURLToPath } from 'node:url';
import { connect, migrateToLatest } from '@clovolio/db';
import { buildApp } from './app.ts';
import { ConfigError, loadConfig } from './config.ts';
import { CronerScheduler } from './jobs/scheduler.ts';
import { recordVersion, snapshotBeforeMigrate } from './lib/upgrade.ts';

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
  const snapshot = await snapshotBeforeMigrate(db, config.databaseUrl, config.version, (m) =>
    console.log(m),
  );
  await migrateToLatest(db.db);
  await recordVersion(db, config.version, snapshot);
  const scheduler = new CronerScheduler(config.tz, (name, err) =>
    console.error(`job ${name} failed`, err),
  );
  const app = await buildApp({ config: { ...config, webRoot }, db, scheduler });
  app.addHook('onClose', async () => db.close());
  const shutdown = async () => {
    await app.close();
    process.exit(0);
  };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  await app.listen({ host: config.host, port: config.port });
  // Fiat rates on start when they are a day old; crypto waits until someone uses the app.
  void app.clovolio.prices
    .tick()
    .catch((e) => app.log.warn({ err: (e as Error).message }, 'startup price refresh failed'));
}

void main();
