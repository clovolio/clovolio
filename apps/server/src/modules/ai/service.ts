/**
 * AI monthly summary: off unless AI_API_KEY is set and the owner
 * turns it on. AI_PROVIDER picks the API: an OpenAI-compatible chat endpoint (default) or the
 * Anthropic Messages API (official SDK). Sends only aggregates — class totals and goal states — never platform or holding
 * names. Notes and lessons only with their own switch. The preview is exactly what is sent.
 */
import Anthropic from '@anthropic-ai/sdk';
import type { FastifyInstance } from 'fastify';
import {
  type AssetClass,
  MissingRateError,
  allocation,
  change,
  evaluateGoal,
  formatMoney,
  formatMonth,
  isNegative,
  isZero,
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
const TIMEOUT_MS = 30_000;
const ANTHROPIC_DEFAULT_MODEL = 'claude-sonnet-5-5';
/** Anthropic models with server-side refusal fallback; others get none. */
const ANTHROPIC_FALLBACK_MODELS = new Set([
  'claude-opus-5-5',
  'claude-opus-5',
  'claude-fable-5-1',
  'claude-fable-5-2',
  'claude-sonnet-5-5',
]);

const failed = () =>
  new AppError(502, 'ai_failed', 'The AI provider did not answer. Try again later.');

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
    // Amounts and months are written the way the app shows them (symbols, compact, month names),
    // so the summary reads like the rest of the app and the model never reformats a number.
    const lang = language === 'id' ? 'id' : 'en';
    const money = (v: string, unit: string) => formatMoney(v, unit, lang, { compact: true });
    const monthName = (m: string) => formatMonth(m, lang, { long: true });
    const delta = cur && before ? change(cur.total, before.total) : null;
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
        target: money(e.target, e.unit),
        current: money(e.current, e.unit),
        pctOfTarget: e.pct,
        status: e.status,
        targetMonth: g.target_month ? monthName(g.target_month) : null,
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
      language: lang,
      month: monthName(month),
      liquidNetWorth: cur ? money(cur.total, base) : null,
      previousMonth: prev ? monthName(prev.month) : null,
      changeVsPrevious: delta
        ? {
            direction: isNegative(delta.abs) ? 'down' : isZero(delta.abs) ? 'same' : 'up',
            amount: money(delta.abs.replace(/^-/, ''), base),
            pct: delta.pct?.replace(/^-/, '') ?? null,
          }
        : null,
      byClass: cur
        ? allocation(cur.byClass)
            .filter((a) => a.value !== '0')
            .map((a) => ({ ...a, value: money(a.value, base) }))
        : [],
      goals: goalStates,
      ...(settings.includeNotes
        ? { monthNote: snap.note, notes: notes.map((n) => ({ kind: n.kind, text: n.text })) }
        : {}),
    };
  }

  return {
    settings: (householdId: string) => getSetting(db, householdId, 'ai', AI_DEFAULTS),
    async saveSettings(householdId: string, userId: string, body: AiSettings) {
      // Rebuild from booleans so no request value is echoed back as is.
      const s: AiSettings = {
        enabled: body.enabled === true,
        includeNotes: body.includeNotes === true,
      };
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
      const system =
        `You write a short monthly summary for a personal, goal-first net worth tracker. ` +
        `Write 3 to 5 plain sentences in ${lang}, speaking to the user. Use only numbers ` +
        `from the data and copy amounts and months exactly as written there (for example "Rp 1.12B", ` +
        `"November 2026"); never rewrite them as currency codes or full digits. Say whether every ` +
        `floor is safe and how targets moved. Do not give ` +
        `advice to buy or sell any asset. No headings, lists or markdown.`;
      const raw =
        config.aiProvider === 'anthropic'
          ? await askAnthropic(system, JSON.stringify(data))
          : await askOpenAi(system, JSON.stringify(data));
      const text = raw
        .replace(/[*#_`>]/g, '')
        .replace(/\s+/g, ' ')
        .trim()
        .slice(0, MAX_CHARS);
      if (!text) throw failed();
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

  /** OpenAI-compatible chat completions (OpenAI, Ollama, LM Studio, gateways). */
  async function askOpenAi(system: string, user: string): Promise<string> {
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
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (e) {
      app.log.warn({ err: e }, 'AI request failed');
      throw failed();
    }
    if (!res.ok) {
      app.log.warn({ status: res.status }, 'AI provider returned an error');
      throw failed();
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    return body.choices?.[0]?.message?.content ?? '';
  }

  /**
   * Anthropic Messages API through the official SDK. Thinking stays on its default and effort is
   * low (a short summary); models that support it fall back server-side when one declines.
   */
  async function askAnthropic(system: string, user: string): Promise<string> {
    const client = new Anthropic({
      apiKey: config.aiApiKey,
      ...(config.aiBaseUrl ? { baseURL: config.aiBaseUrl.replace(/\/+$/, '') } : {}),
      fetch: app.clovolio.fetch,
      timeout: TIMEOUT_MS,
      maxRetries: 1,
    });
    const model = config.aiModel ?? ANTHROPIC_DEFAULT_MODEL;
    const fallback = ANTHROPIC_FALLBACK_MODELS.has(model);
    let res: Anthropic.Beta.BetaMessage;
    try {
      res = await client.beta.messages.create({
        model,
        max_tokens: 16000,
        output_config: { effort: 'low' },
        system,
        messages: [{ role: 'user', content: user }],
        ...(fallback
          ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' as const }
          : {}),
      });
    } catch (e) {
      if (e instanceof Anthropic.APIError)
        app.log.warn({ status: e.status }, 'AI provider returned an error');
      else app.log.warn({ err: e }, 'AI request failed');
      throw failed();
    }
    if (res.stop_reason === 'refusal') {
      app.log.warn({ category: res.stop_details?.category ?? null }, 'AI provider declined');
      throw failed();
    }
    return res.content.flatMap((b) => (b.type === 'text' ? [b.text] : [])).join(' ');
  }
}
