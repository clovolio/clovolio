/**
 * Extension points for downstream distributions. Upstream never imports from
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

export interface PriceQuote {
  unit: string;
  usdPerUnit: string;
  /** Shown in Settings, e.g. 'coingecko'. */
  source: string;
}

/** A source of usd_per_unit prices (built in: CoinGecko Demo for coins, ExchangeRate-API for fiat). */
export interface PriceProvider {
  id: string;
  kind: 'crypto' | 'fiat';
  /** Units this provider can price. */
  supports(unit: string): boolean;
  /** Current prices, one batched call. */
  fetch(units: readonly string[]): Promise<PriceQuote[]>;
  /** Prices on a past date (YYYY-MM-DD), where the provider has history. */
  history?(units: readonly string[], date: string): Promise<PriceQuote[]>;
  /**
   * Optional batch form of `history`: past prices for many dates in as few calls as the source
   * allows. `want` maps each unit to the dates (YYYY-MM-DD) asked for it. Answers go in `quotes`
   * by date; a unit whose call failed (network, rate limit, server error) is listed in `failed`
   * so it is asked again next time. A unit with neither a quote nor a failure had no rate.
   * Without it, the service calls `history` once per date.
   */
  historyRange?(want: Readonly<Record<string, readonly string[]>>): Promise<HistoryRange>;
  /** How many days back `history` reaches, when limited (older dates are not asked). */
  historyWindowDays?: number;
}

export interface HistoryRange {
  quotes: Record<string, PriceQuote[]>;
  failed: string[];
}

export interface Notification {
  userId: string;
  kind: string;
  subject: string;
  /** One or more lines; newlines separate paragraphs in email. */
  text: string;
  /** Link to open (absolute, under ROOT_URL). */
  url?: string;
  /** Label for the email button; the push notification opens `url` on tap. */
  button?: string;
}

/** Delivers reminders (built in: SMTP email, web push). */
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

/** Runs background jobs (built in: in-process croner, single instance). */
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
