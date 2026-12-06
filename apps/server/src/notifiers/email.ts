import type { Kysely } from 'kysely';
import type { Database } from '@clovolio/db';
import type { Notifier } from '../extensions.ts';
import { type Mailer, renderEmail } from '../lib/mail.ts';
import { t } from '../lib/strings.ts';

/** Built-in email notifier: on when SMTP_URL is set. */
export function emailNotifier(db: Kysely<Database>, mailer: Mailer | null): Notifier {
  return {
    id: 'email',
    enabled: () => mailer !== null,
    async send(n) {
      if (!mailer) return;
      const user = await db
        .selectFrom('users')
        .innerJoin('households', 'households.id', 'users.household_id')
        .select(['users.email', 'users.language', 'households.name as server'])
        .where('users.id', '=', n.userId)
        .executeTakeFirst();
      if (!user) return;
      const body = renderEmail({
        lang: user.language,
        heading: n.subject,
        lines: n.text.split('\n').filter(Boolean),
        button: n.url
          ? { label: n.button ?? t(user.language, 'open_button'), url: n.url }
          : undefined,
        footer: t(user.language, 'footer', { server: user.server }),
      });
      await mailer.send({ to: user.email, subject: n.subject, ...body });
    },
  };
}
