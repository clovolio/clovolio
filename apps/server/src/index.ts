// Public API of @clovolio/server for downstream distributions (doc 06 §16).
export { buildApp, API_PREFIX, type BuildAppOptions } from './app.ts';
export { loadConfig, computeFeatures, type Config, type Features } from './config.ts';
export type { AppContext, SessionUser } from './context.ts';
export type {
  AuthProvider,
  Notification,
  Notifier,
  PlatformSource,
  PriceProvider,
  Scheduler,
  ServerPlugin,
} from './extensions.ts';
export { requireAuth, requireOwner, userOf } from './plugins/guards.ts';
export { AppError, badRequest, conflict, forbidden, notFound, unauthorized } from './lib/errors.ts';
