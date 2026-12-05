/** Translated labels for domain enums and API error codes. */
import type { AssetClass } from '@clovolio/core';
import { ApiError } from './api/client.ts';
import { m } from './i18n.ts';

export function classLabel(c: AssetClass): string {
  return {
    cash: m.cls_cash,
    bonds: m.cls_bonds,
    stocks: m.cls_stocks,
    gold: m.cls_gold,
    stable: m.cls_stable,
    crypto: m.cls_crypto,
    receivables: m.cls_receivables,
  }[c]();
}

export type PlatformKind = 'bank' | 'broker' | 'exchange' | 'wallet' | 'personal';
export const PLATFORM_KINDS: PlatformKind[] = ['bank', 'broker', 'exchange', 'wallet', 'personal'];
export function kindLabel(k: PlatformKind): string {
  return {
    bank: m.pkind_bank,
    broker: m.pkind_broker,
    exchange: m.pkind_exchange,
    wallet: m.pkind_wallet,
    personal: m.pkind_personal,
  }[k]();
}

export function sourceLabel(id: string, fallback: string): string {
  if (id === 'manual') return m.source_manual();
  if (id === 'file') return m.source_file();
  return fallback;
}

const ERRORS: Record<string, () => string> = {
  network: m.err_network,
  conflict: m.err_conflict,
  invalid_credentials: m.err_invalid_credentials,
  too_many_attempts: m.err_too_many_attempts,
  setup_locked: m.err_setup_locked,
  weak_password: m.err_weak_password,
  wrong_password: m.err_wrong_password,
  missing_rates: m.err_missing_rates,
  validation: m.err_validation,
  rate_limited: m.err_rate_limited,
  classes_required: m.err_classes_required,
  invalid_amount: m.err_invalid_amount,
  platform_closed: m.err_platform_closed,
};

/** A sentence for the user; known codes are translated, others fall back to a calm generic one. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return (ERRORS[e.code] ?? m.err_generic)();
  return m.err_generic();
}
