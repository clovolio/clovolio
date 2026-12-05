/**
 * Extension points for downstream distributions (doc 06 §16). Upstream never imports from
 * downstream: a private build passes these to `buildApp` and `mountApp` instead of forking.
 * These are public API: keep them small, documented and tested.
 */
import type { FastifyInstance } from 'fastify';
import type { MigrationFolder } from '@clovolio/db';

/** Where a platform's balances come from. Built in: manual entry and file import. */
export interface PlatformSource {
  id: string;
  /** English label; the web app translates known ids. */
  label: string;
}

/** A source of usd_per_unit prices (built in from 0.2: CoinGecko Demo, ExchangeRate-API). */
export interface PriceProvider {
  id: string;
  /** Units this provider can price. */
  supports(unit: string): boolean;
  fetch(units: readonly string[]): Promise<{ unit: string; usdPerUnit: string }[]>;
}

export interface Notification {
  userId: string;
  kind: string;
  subject: string;
  text: string;
  url?: string;
}

/** Delivers reminders (built in from 0.5: SMTP email, web push). */
export interface Notifier {
  id: string;
  enabled(): boolean;
  send(n: Notification): Promise<void>;
}

/** A way to log in. Built in: email + password. */
export interface AuthProvider {
  id: string;
  /** Registers the provider's routes under /api/v1/auth/<id>. */
  register?(app: FastifyInstance): Promise<void>;
}

/** Runs background jobs (built in from 0.2: in-process croner, single instance). */
export interface Scheduler {
  schedule(name: string, cron: string, job: () => Promise<void>): void;
  stop(): Promise<void>;
}

/** A Fastify plugin mounted under /api/v1 with access to `app.clovolio`. */
export type ServerPlugin = (app: FastifyInstance) => Promise<void>;

export interface Extensions {
  plugins: ServerPlugin[];
  features: Record<string, boolean>;
  migrationFolders: MigrationFolder[];
  platformSources: PlatformSource[];
  priceProviders: PriceProvider[];
  notifiers: Notifier[];
  authProviders: AuthProvider[];
  scheduler: Scheduler | null;
}

export const BUILT_IN_PLATFORM_SOURCES: PlatformSource[] = [
  { id: 'manual', label: 'Manual' },
  { id: 'file', label: 'File import' },
];

export const BUILT_IN_AUTH_PROVIDERS: AuthProvider[] = [{ id: 'password' }];
