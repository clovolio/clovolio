/**
 * Configuration comes from env only, validated at start. Fails fast with every
 * problem listed. The feature registry is computed from it and can be extended by buildApp.
 */
import { parseDatabaseUrl } from '@clovolio/db';
import pkg from '../package.json' with { type: 'json' };

export type LogLevel = 'fatal' | 'error' | 'warn' | 'info' | 'debug' | 'trace' | 'silent';

export interface Config {
  version: string;
  nodeEnv: string;
  databaseUrl: string;
  rootUrl: string;
  host: string;
  port: number;
  sessionSecret: string;
  /** false, a hop count, or trusted proxy addresses/CIDRs; never 'trust every hop'. */
  trustProxy: false | number | string;
  /** Per-IP ceiling for /api requests per minute (login has its own stricter limit). */
  rateLimitPerMinute: number;
  tz: string;
  coingeckoApiKey: string | null;
  fiatRatesProvider: string;
  smtpUrl: string | null;
  smtpFrom: string | null;
  aiBaseUrl: string | null;
  aiApiKey: string | null;
  aiModel: string | null;
  /** API spoken to the AI provider: an OpenAI-compatible chat endpoint, or Anthropic Messages. */
  aiProvider: AiProvider;
  enableApiDocs: boolean;
  enableOidc: boolean;
  logLevel: LogLevel;
  /** Directory with the built web app; null to not serve it. */
  webRoot: string | null;
}

export class ConfigError extends Error {
  readonly problems: string[];
  constructor(problems: string[]) {
    super(`Invalid configuration:\n  - ${problems.join('\n  - ')}`);
    this.name = 'ConfigError';
    this.problems = problems;
  }
}

export const AI_PROVIDERS = ['openai', 'anthropic'] as const;
export type AiProvider = (typeof AI_PROVIDERS)[number];

const LEVELS: LogLevel[] = ['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent'];
const TRUE = new Set(['1', 'true', 'yes', 'on']);

export function loadConfig(env: Record<string, string | undefined> = process.env): Config {
  const problems: string[] = [];
  const str = (k: string) => {
    const v = env[k]?.trim();
    return v ? v : null;
  };
  const bool = (k: string) => TRUE.has((env[k] ?? '').trim().toLowerCase());

  // "true" means one proxy in front (Caddy, Nginx, Traefik): the client address is the last
  // X-Forwarded-For entry that proxy added. Trusting every hop would let clients pick their IP.
  const tpRaw = (str('TRUST_PROXY') ?? 'false').trim();
  let trustProxy: false | number | string = false;
  if (TRUE.has(tpRaw.toLowerCase())) trustProxy = 1;
  else if (/^\d+$/.test(tpRaw))
    trustProxy = Number.parseInt(tpRaw, 10); // not money
  else if (!['false', '0', 'no', 'off', ''].includes(tpRaw.toLowerCase())) {
    if (/^[\w.:/,\s-]+$/.test(tpRaw)) trustProxy = tpRaw;
    else problems.push('TRUST_PROXY must be true, false, a hop count, or proxy addresses');
  }
  const databaseUrl = str('DATABASE_URL') ?? 'file:/data/clovolio.db';
  try {
    parseDatabaseUrl(databaseUrl);
  } catch (e) {
    problems.push(`DATABASE_URL: ${(e as Error).message}`);
  }

  let rootUrl = str('ROOT_URL') ?? 'http://localhost:3000';
  while (rootUrl.endsWith('/')) rootUrl = rootUrl.slice(0, -1);
  try {
    const u = new URL(rootUrl);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') throw new Error();
  } catch {
    problems.push('ROOT_URL must be an http:// or https:// URL');
  }

  const portRaw = str('PORT') ?? '3000';
  const port = Number.parseInt(portRaw, 10); // not money
  if (!/^\d+$/.test(portRaw) || port < 1 || port > 65535)
    problems.push('PORT must be a number from 1 to 65535');

  const sessionSecret = str('SESSION_SECRET') ?? '';
  if (!sessionSecret) {
    problems.push(
      'SESSION_SECRET is required (32+ random characters, e.g. `openssl rand -hex 32`)',
    );
  } else if (sessionSecret.length < 32) {
    problems.push('SESSION_SECRET must be at least 32 characters');
  }

  const tz = str('TZ') ?? 'Asia/Jakarta';
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz });
  } catch {
    problems.push(`TZ is not a valid time zone: ${tz}`);
  }

  const rateRaw = str('RATE_LIMIT_PER_MINUTE') ?? '600';
  const rateLimitPerMinute = Number.parseInt(rateRaw, 10); // not money
  if (!/^\d+$/.test(rateRaw) || rateLimitPerMinute < 60)
    problems.push('RATE_LIMIT_PER_MINUTE must be a whole number of at least 60');
  const logLevel = (str('LOG_LEVEL') ?? 'info') as LogLevel;
  if (!LEVELS.includes(logLevel)) problems.push(`LOG_LEVEL must be one of ${LEVELS.join(', ')}`);
  const aiProvider = (str('AI_PROVIDER')?.toLowerCase() ?? 'openai') as AiProvider;
  if (!AI_PROVIDERS.includes(aiProvider))
    problems.push(`AI_PROVIDER must be one of ${AI_PROVIDERS.join(', ')}`);

  if (problems.length) throw new ConfigError(problems);

  return {
    version: pkg.version,
    nodeEnv: str('NODE_ENV') ?? 'production',
    databaseUrl,
    rootUrl,
    host: str('HOST') ?? '0.0.0.0',
    port,
    sessionSecret,
    trustProxy,
    rateLimitPerMinute,
    tz,
    coingeckoApiKey: str('COINGECKO_API_KEY'),
    fiatRatesProvider: str('FIAT_RATES_PROVIDER') ?? 'exchangerate-api-open',
    smtpUrl: str('SMTP_URL'),
    smtpFrom: str('SMTP_FROM'),
    aiBaseUrl: str('AI_BASE_URL'),
    aiApiKey: str('AI_API_KEY'),
    aiModel: str('AI_MODEL'),
    aiProvider,
    enableApiDocs: bool('ENABLE_FEATURE_API_DOCS'),
    enableOidc: bool('ENABLE_FEATURE_OIDC'),
    logLevel,
    webRoot: str('WEB_ROOT'),
  };
}

export type Features = Record<string, boolean>;

/** Built-in features from env. Downstream builds add their own through buildApp. */
export function computeFeatures(config: Config, extra: Features = {}): Features {
  return {
    email: !!config.smtpUrl,
    ai: !!config.aiApiKey,
    push: false,
    apiDocs: config.enableApiDocs || config.nodeEnv === 'development',
    oidc: config.enableOidc,
    ...extra,
  };
}

export const isHttps = (config: Pick<Config, 'rootUrl'>): boolean =>
  config.rootUrl.startsWith('https://');

/** Plain http:// on something other than localhost: owners see a warning banner. */
export function httpWarning(config: Pick<Config, 'rootUrl'>): boolean {
  const u = new URL(config.rootUrl);
  return u.protocol === 'http:' && !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname);
}
