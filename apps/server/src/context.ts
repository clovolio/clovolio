import type { Kysely } from 'kysely';
import type { Database, DialectName } from '@clovolio/db';
import { newId, nowIso } from '@clovolio/db';
import type { Config, Features } from './config.ts';
import type { Extensions, Notification } from './extensions.ts';
import type { Mailer } from './lib/mail.ts';
import type { Clock } from './lib/time.ts';
import type { PriceService } from './modules/prices/service.ts';

export interface SessionUser {
  id: string;
  householdId: string;
  name: string;
  email: string;
  role: 'owner' | 'viewer';
  language: string;
}

export interface AppContext {
  config: Config;
  db: Kysely<Database>;
  dialect: DialectName;
  features: Features;
  clock: Clock;
  ext: Extensions;
  prices: PriceService;
  /** fetch for outbound calls (AI provider); tests inject a fake. */
  fetch: typeof fetch;
  /** SMTP mailer when SMTP_URL is set. */
  mailer: Mailer | null;
  /** Send through every enabled notifier (email, push, downstream ones); failures are logged. */
  notify(n: Notification): Promise<void>;
  audit(entry: {
    householdId: string | null;
    userId: string | null;
    action: string;
    meta?: unknown;
  }): Promise<void>;
}

export function makeAudit(db: Kysely<Database>): AppContext['audit'] {
  return async ({ householdId, userId, action, meta }) => {
    await db
      .insertInto('audit_log')
      .values({
        id: newId(),
        household_id: householdId,
        user_id: userId,
        action,
        meta: meta === undefined ? null : JSON.stringify(meta),
        created_at: nowIso(),
      })
      .execute();
  };
}

declare module 'fastify' {
  interface FastifyInstance {
    clovolio: AppContext;
  }
  interface FastifyRequest {
    user: SessionUser | null;
    sessionId: string | null;
  }
}
