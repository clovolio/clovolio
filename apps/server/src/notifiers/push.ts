/** Web push (doc 06 §2, §8): VAPID keys made on first use and kept in kv. */
import type { Kysely } from 'kysely';
import * as webpush from 'web-push';
import { type Database, newId, nowIso } from '@clovolio/db';
import type { Notifier } from '../extensions.ts';

export interface PushSubscription {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}
export type PushSend = (
  sub: PushSubscription,
  payload: string,
  vapid: { subject: string; publicKey: string; privateKey: string },
) => Promise<void>;

const defaultSend: PushSend = async (sub, payload, vapid) => {
  await webpush.sendNotification(sub, payload, {
    vapidDetails: vapid,
    TTL: 60 * 60 * 24,
  });
};

export async function vapidKeys(db: Kysely<Database>) {
  const row = await db
    .selectFrom('kv')
    .select('value')
    .where('key', '=', 'vapid')
    .executeTakeFirst();
  if (row) return JSON.parse(row.value) as { publicKey: string; privateKey: string };
  const keys = webpush.generateVAPIDKeys();
  await db
    .insertInto('kv')
    .values({ key: 'vapid', value: JSON.stringify(keys), updated_at: nowIso() })
    .onConflict((oc) => oc.column('key').doNothing())
    .execute();
  // Another process may have won the race; read back what was stored.
  const stored = await db
    .selectFrom('kv')
    .select('value')
    .where('key', '=', 'vapid')
    .executeTakeFirstOrThrow();
  return JSON.parse(stored.value) as { publicKey: string; privateKey: string };
}

/** Push services of Chrome/Edge/Android, Firefox, Windows and Safari. */
const PUSH_HOSTS = [
  /^fcm\.googleapis\.com$/,
  /^android\.googleapis\.com$/,
  /(^|\.)push\.services\.mozilla\.com$/,
  /\.notify\.windows\.com$/,
  /(^|\.)push\.apple\.com$/,
];

export function isPushEndpoint(endpoint: string): boolean {
  let u: URL;
  try {
    u = new URL(endpoint);
  } catch {
    return false;
  }
  return u.protocol === 'https:' && !u.port && PUSH_HOSTS.some((r) => r.test(u.hostname));
}

export async function saveSubscription(
  db: Kysely<Database>,
  userId: string,
  sub: PushSubscription,
) {
  await db.deleteFrom('push_subscriptions').where('endpoint', '=', sub.endpoint).execute();
  await db
    .insertInto('push_subscriptions')
    .values({
      id: newId(),
      user_id: userId,
      endpoint: sub.endpoint,
      keys: JSON.stringify(sub.keys),
      created_at: nowIso(),
    })
    .execute();
}

export function pushNotifier(
  db: Kysely<Database>,
  rootUrl: string,
  send: PushSend = defaultSend,
): Notifier {
  return {
    id: 'push',
    enabled: () => true,
    async send(n) {
      const subs = await db
        .selectFrom('push_subscriptions')
        .selectAll()
        .where('user_id', '=', n.userId)
        .execute();
      if (!subs.length) return;
      const keys = await vapidKeys(db);
      const vapid = {
        subject: rootUrl.startsWith('https://') ? rootUrl : 'mailto:admin@localhost',
        ...keys,
      };
      const payload = JSON.stringify({ title: n.subject, body: n.text.split('\n')[0], url: n.url });
      for (const s of subs) {
        if (!isPushEndpoint(s.endpoint)) continue;
        try {
          await send({ endpoint: s.endpoint, keys: JSON.parse(s.keys) }, payload, vapid);
        } catch (e) {
          // Gone or not found: the browser dropped this subscription.
          const code = (e as { statusCode?: number }).statusCode;
          if (code === 404 || code === 410)
            await db.deleteFrom('push_subscriptions').where('id', '=', s.id).execute();
          else throw e;
        }
      }
    },
  };
}
