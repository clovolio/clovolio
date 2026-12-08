import { describe, expect, it } from 'vitest';
import { ConfigError, computeFeatures, httpWarning, loadConfig } from '../src/config.ts';

const ok = { SESSION_SECRET: 'x'.repeat(32) };

describe('loadConfig', () => {
  it('uses documented defaults', () => {
    const c = loadConfig(ok);
    expect(c).toMatchObject({
      databaseUrl: 'file:/data/clovolio.db',
      rootUrl: 'http://localhost:3000',
      host: '0.0.0.0',
      port: 3000,
      tz: 'Asia/Jakarta',
      logLevel: 'info',
      trustProxy: false,
      rateLimitPerMinute: 600,
      aiProvider: 'openai',
    });
  });
  it('fails fast and lists every problem', () => {
    try {
      loadConfig({
        SESSION_SECRET: 'short',
        PORT: 'abc',
        DATABASE_URL: 'mysql://x',
        ROOT_URL: 'ftp://x',
        TZ: 'Mars/Base',
        LOG_LEVEL: 'loud',
        RATE_LIMIT_PER_MINUTE: '5',
        AI_PROVIDER: 'gemini',
      });
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).problems).toHaveLength(8);
    }
    expect(() => loadConfig({})).toThrow(/SESSION_SECRET is required/);
  });
  it('computes features and the http warning', () => {
    const c = loadConfig({ ...ok, SMTP_URL: 'smtp://x', ROOT_URL: 'http://192.168.1.10:3000/' });
    expect(c.rootUrl).toBe('http://192.168.1.10:3000');
    expect(computeFeatures(c, { extra: true })).toMatchObject({
      email: true,
      ai: false,
      extra: true,
    });
    expect(httpWarning(c)).toBe(true);
    expect(httpWarning({ rootUrl: 'https://money.example.com' })).toBe(false);
    expect(httpWarning({ rootUrl: 'http://localhost:3000' })).toBe(false);
  });
});
