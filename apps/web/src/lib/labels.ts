/** Translated labels for domain enums and API error codes. */
import type { AssetClass } from '@clovolio/core';
import { ApiError } from './api/client.ts';
import { locale, m } from './i18n.ts';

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
  invalid_rate: m.err_invalid_rate,
  invalid_month: m.err_asset_month,
  purchase_value: m.err_purchase_value,
  platform_closed: m.err_platform_closed,
  realign_required: m.err_realign_required,
  note_required: m.err_note_required,
  already_saved: m.err_already_saved,
  future_month: m.err_future_month,
  file_too_large: m.err_file_too_large,
  unreadable_file: m.err_unreadable_file,
  too_many_rows: m.err_too_many_rows,
  invalid_mapping: m.err_invalid_mapping,
  invalid_source: m.err_invalid_source,
  still_cooling: m.err_still_cooling,
  not_cooling: m.err_not_cooling,
  not_a_backup: m.err_not_a_backup,
  unsupported_version: m.err_unsupported_version,
  missing_table: m.err_backup_checks,
  bad_value: m.err_backup_checks,
  bad_reference: m.err_backup_checks,
  duplicate: m.err_backup_checks,
  passphrase_required: m.err_passphrase_required,
  wrong_passphrase: m.err_wrong_passphrase,
  weak_passphrase: m.err_weak_passphrase,
  email_taken: m.err_email_taken,
  last_owner: m.err_last_owner,
  cannot_remove_self: m.err_cannot_remove_self,
  invalid_invite: m.err_invalid_invite,
  invalid_code: m.err_invalid_code,
  ai_off: m.err_ai_off,
  ai_failed: m.err_ai_failed,
  feature_off: m.err_feature_off,
  login_expired: m.err_login_expired,
  totp_setup_expired: m.err_totp_setup_expired,
  totp_already_on: m.err_totp_already_on,
};

/** A sentence for the user; known codes are translated, others fall back to a calm generic one. */
export function errorText(e: unknown): string {
  if (e instanceof ApiError) return (ERRORS[e.code] ?? m.err_generic)();
  return m.err_generic();
}

/** "3 min ago" style age. */
export function ageText(minutes: number): string {
  if (minutes < 2) return m.age_just_now();
  if (minutes < 60) return m.age_minutes({ n: String(minutes) });
  if (minutes < 60 * 48) return m.age_hours({ n: String(Math.floor(minutes / 60)) });
  return m.age_days({ n: String(Math.floor(minutes / 1440)) });
}

export function rateSourceLabel(source: string): string {
  if (source === 'coingecko') return m.src_coingecko();
  if (source === 'exchangerate-api' || source === 'frankfurter') return m.src_fiat();
  if (source === 'derived-paxg') return m.src_derived();
  if (source === 'manual') return m.src_manual();
  return source;
}

export function assetKindLabel(k: string): string {
  return (
    (
      {
        property: m.asset_kind_property,
        vehicle: m.asset_kind_vehicle,
        business: m.asset_kind_business,
        other: m.asset_kind_other,
      } as Record<string, () => string>
    )[k] ?? m.asset_kind_other
  )();
}

/** "Indonesian Rupiah" / "Rupiah Indonesia": the browser's own currency names, no strings to keep. */
export function currencyName(code: string): string {
  try {
    return new Intl.DisplayNames([locale()], { type: 'currency' }).of(code) ?? code;
  } catch {
    return code;
  }
}
