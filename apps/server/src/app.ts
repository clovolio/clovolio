/**
 * buildApp: the Fastify instance used by main.ts, tests, the CLI and downstream builds.
 * Everything downstream needs goes through BuildAppOptions.
 */
import { resolve } from 'node:path';
import Fastify, { type FastifyInstance } from 'fastify';
import { type TypeBoxTypeProvider, TypeBoxValidatorCompiler } from '@fastify/type-provider-typebox';
import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import { type Db, type MigrationFolder, connect } from '@clovolio/db';
import { type Config, computeFeatures } from './config.ts';
import { type AppContext, makeAudit } from './context.ts';
import {
  type AuthProvider,
  BUILT_IN_AUTH_PROVIDERS,
  BUILT_IN_PLATFORM_SOURCES,
  type Extensions,
  type Notifier,
  type PlatformSource,
  type PriceProvider,
  type Scheduler,
  type ServerPlugin,
} from './extensions.ts';
import { type Clock, systemClock } from './lib/time.ts';
import { type Mailer, smtpMailer } from './lib/mail.ts';
import { emailNotifier } from './notifiers/email.ts';
import { type PushSend, pushNotifier } from './notifiers/push.ts';
import { registerJobs } from './jobs/index.ts';
import { type Fetch, coinGeckoProvider, fiatProvider } from './modules/prices/providers.ts';
import { PriceService } from './modules/prices/service.ts';
import { priceRoutes } from './modules/prices/routes.ts';
import { noteRoutes } from './modules/notes/routes.ts';
import { settingsRoutes } from './modules/settings/routes.ts';
import { lifeEventRoutes } from './modules/life-events/routes.ts';
import { assetRoutes } from './modules/assets/routes.ts';
import { timelineRoutes } from './modules/timeline/routes.ts';
import { importRoutes } from './modules/import/routes.ts';
import { buyRoutes } from './modules/buys/routes.ts';
import { backupRoutes } from './modules/backup/routes.ts';
import { userRoutes } from './modules/users/routes.ts';
import { reminderRoutes } from './modules/reminders/routes.ts';
import { aiRoutes } from './modules/ai/routes.ts';
import { registerErrorHandling, registerNotFound } from './plugins/errors.ts';
import { securityPlugin } from './plugins/security.ts';
import { sessionPlugin } from './plugins/session.ts';
import { webPlugin } from './plugins/web.ts';
import { authRoutes } from './modules/auth/routes.ts';
import { checkinRoutes } from './modules/checkins/routes.ts';
import { configRoutes } from './modules/config/routes.ts';
import { goalRoutes } from './modules/goals/routes.ts';
import { healthRoutes } from './modules/health/routes.ts';
import { platformRoutes } from './modules/platforms/routes.ts';
import { setupRoutes } from './modules/setup/routes.ts';
import { summaryRoutes } from './modules/summary/routes.ts';

export interface BuildAppOptions {
  config: Config;
  /** An open database; when omitted one is opened from config.databaseUrl (and closed with the app). */
  db?: Db;
  clock?: Clock;
  /** Extra Fastify plugins, mounted under /api/v1 after the core routes. */
  plugins?: ServerPlugin[];
  /** Extra feature flags (e.g. { billing: true }); they appear in GET /api/v1/config. */
  features?: Record<string, boolean>;
  /** Extra migration folders; main.ts runs them after core migrations. */
  migrationFolders?: MigrationFolder[];
  platformSources?: PlatformSource[];
  priceProviders?: PriceProvider[];
  notifiers?: Notifier[];
  authProviders?: AuthProvider[];
  scheduler?: Scheduler;
  /** Serve the built web app from this directory (default: config.webRoot). */
  webRoot?: string | null;
  /** fetch used by the built-in price providers (tests inject a fake). */
  fetch?: Fetch;
  /** Replace the built-in price providers (e.g. [] in tests); `priceProviders` are added after. */
  builtInPriceProviders?: PriceProvider[];
  /** Replace the SMTP mailer (tests capture mail); null turns email off. */
  mailer?: Mailer | null;
  /** Replace the web push sender (tests). */
  pushSend?: PushSend;
  /** pino logger options override (tests pass { level: 'silent' } or a stream). */
  logger?: boolean | object;
}

export const API_PREFIX = '/api/v1';

/** pino redaction for secrets. */
export const REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.password',
  '*.currentPassword',
  '*.newPassword',
  '*.passphrase',
  '*.totp',
  '*.ticket',
  '*.secret',
  '*.recoveryCodes',
  '*.code',
  '*.sessionSecret',
  '*.apiKey',
  '*.coingeckoApiKey',
  '*.aiApiKey',
  '*.smtpUrl',
  'config.*',
];

/** Request log serializer: invite tokens in paths are replaced (they grant an account). */
export const redactUrl = (url: unknown) =>
  typeof url === 'string' ? url.replace(/(\/invites?\/)[^/?#]+/g, '$1[redacted]') : url;
export const LOG_SERIALIZERS = {
  req(req: { method?: string; url?: unknown; ip?: string; hostname?: string }) {
    return {
      method: req.method,
      url: redactUrl(req.url),
      hostname: req.hostname,
      remoteAddress: req.ip,
    };
  },
};

export async function buildApp(opts: BuildAppOptions): Promise<FastifyInstance> {
  const { config } = opts;
  const app = Fastify({
    logger: opts.logger ?? {
      level: config.logLevel,
      redact: { paths: REDACT_PATHS, censor: '[redacted]' },
      serializers: LOG_SERIALIZERS,
    },
    // A hop count trusts only that many proxies nearest the server (proxy-addr hop index).
    trustProxy:
      typeof config.trustProxy === 'number'
        ? (
            (n: number) => (_addr: string, hop: number) =>
              hop < n
          )(config.trustProxy)
        : config.trustProxy,
    bodyLimit: 1024 * 1024,
  })
    .withTypeProvider<TypeBoxTypeProvider>()
    .setValidatorCompiler(TypeBoxValidatorCompiler);

  const ownDb = !opts.db;
  const db = opts.db ?? connect(config.databaseUrl);
  const ext: Extensions = {
    plugins: opts.plugins ?? [],
    features: opts.features ?? {},
    migrationFolders: opts.migrationFolders ?? [],
    platformSources: [...BUILT_IN_PLATFORM_SOURCES, ...(opts.platformSources ?? [])],
    priceProviders: [
      ...(opts.builtInPriceProviders ?? [
        ...(config.coingeckoApiKey ? [coinGeckoProvider(config.coingeckoApiKey, opts.fetch)] : []),
        ...(config.fiatRatesProvider === 'none' ? [] : [fiatProvider(opts.fetch)]),
      ]),
      ...(opts.priceProviders ?? []),
    ],
    notifiers: [],
    authProviders: [...BUILT_IN_AUTH_PROVIDERS, ...(opts.authProviders ?? [])],
    scheduler: opts.scheduler ?? null,
  };
  const mailer =
    opts.mailer !== undefined
      ? opts.mailer
      : config.smtpUrl
        ? smtpMailer(config.smtpUrl, config.smtpFrom ?? 'Clovolio <clovolio@localhost>')
        : null;
  ext.notifiers.push(
    emailNotifier(db.db, mailer),
    pushNotifier(db.db, config.rootUrl, opts.pushSend),
    ...(opts.notifiers ?? []),
  );
  const ctx: AppContext = {
    config,
    db: db.db,
    dialect: db.dialect,
    features: computeFeatures(config, ext.features),
    clock: opts.clock ?? systemClock,
    ext,
    audit: makeAudit(db.db),
    fetch: opts.fetch ?? globalThis.fetch,
    mailer,
    async notify(n) {
      for (const nf of ext.notifiers) {
        if (!nf.enabled()) continue;
        try {
          await nf.send(n);
        } catch (e) {
          app.log.warn({ err: e, notifier: nf.id, kind: n.kind }, 'notification failed');
        }
      }
    },
    prices: new PriceService({
      db: db.db,
      clock: opts.clock ?? systemClock,
      providers: ext.priceProviders,
      log: app.log,
      tz: config.tz,
    }),
  };
  app.decorate('clovolio', ctx);
  if (ownDb) app.addHook('onClose', async () => db.close());

  registerErrorHandling(app);
  await securityPlugin(app);
  await sessionPlugin(app);

  if (ctx.features.apiDocs) {
    await app.register(swagger, {
      openapi: {
        info: { title: 'Clovolio API', version: config.version, license: { name: 'AGPL-3.0' } },
        components: {
          securitySchemes: { session: { type: 'apiKey', in: 'cookie', name: 'clovolio_session' } },
        },
      },
    });
    await app.register(swaggerUi, { routePrefix: '/api/docs', staticCSP: true });
  }

  await app.register(
    async (api) => {
      await healthRoutes(api);
      await configRoutes(api);
      await setupRoutes(api);
      await authRoutes(api);
      await platformRoutes(api);
      await checkinRoutes(api);
      await goalRoutes(api);
      await summaryRoutes(api);
      await priceRoutes(api);
      await noteRoutes(api);
      await settingsRoutes(api);
      await lifeEventRoutes(api);
      await assetRoutes(api);
      await timelineRoutes(api);
      await importRoutes(api);
      await buyRoutes(api);
      await backupRoutes(api);
      await userRoutes(api);
      await reminderRoutes(api);
      await aiRoutes(api);
      for (const p of ctx.ext.authProviders)
        if (p.register)
          await api.register(async (a) => p.register!(a), { prefix: `/auth/${p.id}` });
      for (const plugin of ext.plugins) await api.register(async (a) => plugin(a));
    },
    { prefix: API_PREFIX },
  );

  const webRoot = opts.webRoot === undefined ? config.webRoot : opts.webRoot;
  const spa = webRoot ? await webPlugin(app, resolve(webRoot)) : false;
  registerNotFound(app, spa);
  registerJobs(app);

  return app;
}
