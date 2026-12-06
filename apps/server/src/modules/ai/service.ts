/**
 * AI monthly summary (doc 01 §7.12, doc 06 §11.2): off unless AI_API_KEY is set and the owner
 * turns it on. Sends only aggregates — class totals and goal states — never platform or holding
 * names. Notes and lessons only with their own switch. The preview is exactly what is sent.
 */
import type { FastifyInstance } from 'fastify';
import {
  type AssetClass,
  MissingRateError,
  allocation,
  change,
  evaluateGoal,
  snapshotTotals,
} from '@clovolio/core';
import { nowIso } from '@clovolio/db';
import { AppError, badRequest, notFound } from '../../lib/errors.ts';
import { findHousehold } from '../auth/repo.ts';
import { getSnapshot, previousSaved } from '../checkins/repo.ts';
import { listGoals } from '../goals/repo.ts';
import { listHoldings } from '../platforms/repo.ts';
import { getSetting, putSetting } from '../settings/repo.ts';

export interface AiSettings {
  enabled: boolean;
  includeNotes: boolean;
}
export const AI_DEFAULTS: AiSettings = { enabled: false, includeNotes: false };
const MAX_CHARS = 1500;

export function aiService(app: FastifyInstance) {
  const { db, config, features, audit } = app.clovolio;

  async function payload(householdId: string, month: string, language: string) {
    const [snap, prev, holdings, goals, house, settings] = await Promise.all([
      getSnapshot(db, householdId, month),
      previousSaved(db, householdId, month),
      listHoldings(db, householdId),
      listGoals(db, householdId),
      findHousehold(db, householdId),
      getSetting(db, householdId, 'ai', AI_DEFAULTS),
    ]);
    if (!snap || snap.status !== 'saved') throw notFound('Saved check-in');
    const base = house.base_currency;
    const placed = holdings.map((h) => ({
      id: h.id,
      platformId: h.platform_id,
      assetClass: h.asset_class as AssetClass,
      unit: h.unit,
    }));
    const totalsOf = (s: typeof snap | null) => {
      if (!s) return null;
      try {
        return snapshotTotals(placed, s.values, s.rates, base);
      } catch (e) {
        if (e instanceof MissingRateError) return null;
        throw e;
      }
    };
    const cur = totalsOf(snap);
    const before = totalsOf(prev);
    const refs = placed.map((h) => ({ id: h.id, assetClass: h.assetClass, unit: h.unit }));
    const goalStates = goals.map((g) => {
      const e = evaluateGoal(
        {
          kind: g.kind,
          measure: g.measure,
          classes: g.classes as AssetClass[],
          currency: g.currency,
          amount: g.amount,
        },
        refs,
        { values: snap.values, rates: snap.rates },
      );
      return {
        kind: g.kind,
        measure: g.measure,
        classes: g.classes,
        unit: e.unit,
        target: e.target,
        current: e.current,
        pctOfTarget: e.pct,
        status: e.status,
        targetMonth: g.target_month,
      };
    });
    const notes = settings.includeNotes
      ? await db
          .selectFrom('notes')
          .select(['kind', 'text'])
          .where('household_id', '=', householdId)
          .where('month', '=', month)
          .execute()
      : [];
    return {
      language: language === 'id' ? 'id' : 'en',
      month,
      baseCurrency: base,
      liquidNetWorth: cur?.total ?? null,
      previousMonth: prev?.month ?? null,
      changeVsPrevious: cur && before ? change(cur.total, before.total) : null,
      byClass: cur ? allocation(cur.byClass).filter((a) => a.value !== '0') : [],
      goals: goalStates,
      ...(settings.includeNotes
        ? { monthNote: snap.note, notes: notes.map((n) => ({ kind: n.kind, text: n.text })) }
        : {}),
    };
  }

  return {
    settings: (householdId: string) => getSetting(db, householdId, 'ai', AI_DEFAULTS),
    async saveSettings(householdId: string, userId: string, s: AiSettings) {
      await putSetting(db, householdId, 'ai', s);
      await audit({ householdId, userId, action: 'ai.settings', meta: s });
      return s;
    },
    payload,

    async stored(householdId: string, month: string, language: string) {
      const row = await db
        .selectFrom('ai_summaries')
        .select(['text', 'created_at'])
        .where('household_id', '=', householdId)
        .where('month', '=', month)
        .where('language', '=', language === 'id' ? 'id' : 'en')
        .executeTakeFirst();
      return row ? { month, text: row.text, createdAt: row.created_at } : null;
    },

    async generate(householdId: string, userId: string, month: string, language: string) {
      if (!features.ai || !config.aiApiKey)
        throw new AppError(404, 'feature_off', 'AI summaries are not set up on this server.');
      if (!(await getSetting(db, householdId, 'ai', AI_DEFAULTS)).enabled)
        throw badRequest('ai_off', 'Turn on AI summaries in Settings first.');
      const data = await payload(householdId, month, language);
      const lang = data.language === 'id' ? 'Indonesian (casual, use "kamu")' : 'English';
      const url = `${(config.aiBaseUrl ?? 'https://api.openai.com/v1').replace(/\/$/, '')}/chat/completions`;
      let res: Response;
      try {
        res = await app.clovolio.fetch(url, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${config.aiApiKey}`,
          },
          body: JSON.stringify({
            model: config.aiModel ?? 'gpt-4o-mini',
            temperature: 0.3,
            max_tokens: 400,
            messages: [
              {
                role: 'system',
                content:
                  `You write a short monthly summary for a personal, goal-first net worth tracker. ` +
                  `Write 3 to 5 plain sentences in ${lang}, speaking to the user. Use only numbers ` +
                  `from the data. Say whether every floor is safe and how targets moved. Do not give ` +
                  `advice to buy or sell any asset. No headings, lists or markdown.`,
              },
              { role: 'user', content: JSON.stringify(data) },
            ],
          }),
          signal: AbortSignal.timeout(30_000),
        });
      } catch (e) {
        app.log.warn({ err: e }, 'AI request failed');
        throw new AppError(502, 'ai_failed', 'The AI provider did not answer. Try again later.');
      }
      if (!res.ok) {
        app.log.warn({ status: res.status }, 'AI provider returned an error');
        throw new AppError(502, 'ai_failed', 'The AI provider did not answer. Try again later.');
      }
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const text = (body.choices?.[0]?.message?.content ?? '')
        .replace(/[*#_`>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_CHARS);
      if (!text)
        throw new AppError(502, 'ai_failed', 'The AI provider did not answer. Try again later.');
      const now = nowIso();
      await db
        .insertInto('ai_summaries')
        .values({
          household_id: householdId,
          month,
          language: data.language,
          text,
          created_at: now,
          updated_at: now,
        })
        .onConflict((oc) =>
          oc.columns(['household_id', 'month', 'language']).doUpdateSet({ text, updated_at: now }),
        )
        .execute();
      await audit({ householdId, userId, action: 'ai.summary', meta: { month } });
      return { month, text, createdAt: now };
    },
  };
}
