/**
 * Reminders (doc 01 §7.11, doc 06 §10): monthly check-in on the 1st at 08:00, weekly goals on
 * Sunday evening, cooling-off end, and floor alerts for viewers. Each send is claimed once in kv,
 * so a job that runs twice (restart, overlap) never sends twice.
 */
import type { FastifyInstance } from 'fastify';
import { type Locale, currentMonth, formatMonth, isDue } from '@clovolio/core';
import { nowIso } from '@clovolio/db';
import { t } from '../../lib/strings.ts';
import { latestSaved } from '../checkins/repo.ts';
import { getSetting, viewerSettings } from '../settings/repo.ts';

export interface ReminderSettings {
  monthly: boolean;
  weekly: boolean;
  cooling: boolean;
}
export const REMINDER_DEFAULTS: ReminderSettings = { monthly: true, weekly: true, cooling: true };

const loc = (lang: string): Locale => (lang === 'id' ? 'id' : 'en');

export function reminderService(app: FastifyInstance) {
  const { db, clock, config } = app.clovolio;
  const link = (path: string) => `${config.rootUrl.replace(/\/$/, '')}${path}`;

  /** True the first time a key is claimed. */
  async function claim(key: string) {
    const now = nowIso();
    const r = await db
      .insertInto('kv')
      .values({ key: `remind.${key}`, value: now, updated_at: now })
      .onConflict((oc) => oc.column('key').doNothing())
      .executeTakeFirst();
    return Number(r.numInsertedOrUpdatedRows ?? 0) > 0; // not money
  }

  async function households() {
    return db.selectFrom('households').select('id').execute();
  }
  async function members(householdId: string, role?: 'owner' | 'viewer') {
    let q = db
      .selectFrom('users')
      .select(['id', 'language', 'role'])
      .where('household_id', '=', householdId);
    if (role) q = q.where('role', '=', role);
    return q.execute();
  }
  const settings = (householdId: string) =>
    getSetting(db, householdId, 'reminders', REMINDER_DEFAULTS);

  return {
    async monthly() {
      const month = currentMonth(clock.now(), config.tz);
      for (const h of await households()) {
        if (!(await settings(h.id)).monthly) continue;
        const [last] = await latestSaved(db, h.id, 1);
        if (!isDue(last?.month ?? null, month)) continue;
        for (const u of await members(h.id, 'owner')) {
          if (!(await claim(`monthly.${month}.${u.id}`))) continue;
          const name = formatMonth(month, loc(u.language), { long: true, monthOnly: true });
          await app.clovolio.notify({
            userId: u.id,
            kind: 'monthly',
            subject: t(u.language, 'monthly_subject', { month: name }),
            text: t(u.language, 'monthly_line1'),
            url: link('/checkin'),
            button: t(u.language, 'monthly_button'),
          });
        }
      }
    },

    async weekly() {
      const day = clock.now().toISOString().slice(0, 10);
      const { goalService } = await import('../goals/service.ts');
      for (const h of await households()) {
        if (!(await settings(h.id)).weekly) continue;
        const goals = await goalService(app).list(h.id);
        if (!goals.items.length) continue;
        const broken = goals.items.find((g) => g.evaluation.broken);
        const cooling = await db
          .selectFrom('buys')
          .select('what')
          .where('household_id', '=', h.id)
          .where('status', '=', 'cooling')
          .execute();
        for (const u of await members(h.id)) {
          if (!(await claim(`weekly.${day}.${u.id}`))) continue;
          const lines = [
            broken
              ? t(u.language, 'weekly_broken', { name: broken.name })
              : t(u.language, 'weekly_safe'),
            ...(u.role === 'owner'
              ? cooling.map((b) => t(u.language, 'weekly_cooling', { what: b.what }))
              : []),
          ];
          await app.clovolio.notify({
            userId: u.id,
            kind: 'weekly',
            subject: t(u.language, 'weekly_subject'),
            text: lines.join('\n'),
            url: link('/'),
          });
        }
      }
    },

    async coolingEnded() {
      const now = clock.now().toISOString();
      const due = await db
        .selectFrom('buys')
        .select(['id', 'household_id', 'what'])
        .where('status', '=', 'cooling')
        .where('cooling_until', '<=', now)
        .execute();
      for (const b of due) {
        if (!(await settings(b.household_id)).cooling) continue;
        if (!(await claim(`cooling.${b.id}`))) continue;
        for (const u of await members(b.household_id, 'owner'))
          await app.clovolio.notify({
            userId: u.id,
            kind: 'cooling',
            subject: t(u.language, 'cooling_subject', { what: b.what }),
            text: t(u.language, 'cooling_line1', { what: b.what }),
            url: link('/buy'),
            button: t(u.language, 'cooling_button'),
          });
      }
    },

    /** After a check-in is saved: tell viewers about floors that broke (when shared). */
    async floorsBroke(householdId: string, month: string, goalNames: string[]) {
      if (!goalNames.length || !(await viewerSettings(db, householdId)).alerts) return;
      for (const u of await members(householdId, 'viewer')) {
        if (!(await claim(`floor.${month}.${u.id}`))) continue;
        const m = formatMonth(month, loc(u.language), { long: true });
        await app.clovolio.notify({
          userId: u.id,
          kind: 'floor',
          subject: t(u.language, 'floor_subject', { name: goalNames[0]! }),
          text: goalNames
            .map((name) => t(u.language, 'floor_line1', { month: m, name }))
            .join('\n'),
          url: link('/'),
        });
      }
    },
  };
}
