/** Units (fiat, stablecoins, coins, gold) and asset classes. */

export type UnitKind = 'fiat' | 'stablecoin' | 'coin' | 'metal';

export interface UnitInfo {
  code: string;
  kind: UnitKind;
  /** Decimals used for input and full display. */
  decimals: number;
  /** Prefix symbol for fiat ("Rp", "$"). */
  symbol?: string;
}

const u = (code: string, kind: UnitKind, decimals: number, symbol?: string): UnitInfo =>
  symbol ? { code, kind, decimals, symbol } : { code, kind, decimals };

export const UNITS: Readonly<Record<string, UnitInfo>> = Object.freeze({
  IDR: u('IDR', 'fiat', 0, 'Rp'),
  USD: u('USD', 'fiat', 2, '$'),
  SGD: u('SGD', 'fiat', 2, 'S$'),
  EUR: u('EUR', 'fiat', 2, '€'),
  JPY: u('JPY', 'fiat', 0, '¥'),
  MYR: u('MYR', 'fiat', 2, 'RM'),
  AUD: u('AUD', 'fiat', 2, 'A$'),
  SAR: u('SAR', 'fiat', 2, 'SAR'),
  GBP: u('GBP', 'fiat', 2, '£'),
  CNY: u('CNY', 'fiat', 2, 'CN¥'),
  USDT: u('USDT', 'stablecoin', 2),
  USDC: u('USDC', 'stablecoin', 2),
  BTC: u('BTC', 'coin', 8),
  ETH: u('ETH', 'coin', 8),
  SOL: u('SOL', 'coin', 6),
  PAXG: u('PAXG', 'coin', 6),
  XAUT: u('XAUT', 'coin', 6),
  GOLDG: u('GOLDG', 'metal', 4),
  /** One troy ounce of gold; PAXG and XAUT are each backed by one. */
  XAU: u('XAU', 'metal', 4),
});

export type UnitCode = keyof typeof UNITS & string;

export const ASSET_CLASSES = [
  'cash',
  'bonds',
  'stocks',
  'gold',
  'stable',
  'crypto',
  'receivables',
] as const;
export type AssetClass = (typeof ASSET_CLASSES)[number];

export function isUnitCode(code: string): boolean {
  return Object.hasOwn(UNITS, code);
}

export function isAssetClass(c: string): c is AssetClass {
  return (ASSET_CLASSES as readonly string[]).includes(c);
}

export function getUnit(code: string): UnitInfo {
  const info = UNITS[code];
  if (!info) throw new RangeError(`Unknown unit: ${code}`);
  return info;
}

export const unitDecimals = (code: string): number => getUnit(code).decimals;

export function fiatUnits(): string[] {
  return Object.values(UNITS)
    .filter((x) => x.kind === 'fiat')
    .map((x) => x.code);
}

/** Classification defaults: coins → crypto, USDT/USDC → stable, PAXG/gold grams → gold. */
export function suggestClass(unit: string, fallback: AssetClass = 'cash'): AssetClass {
  if (unit === 'PAXG' || unit === 'GOLDG') return 'gold';
  const kind = UNITS[unit]?.kind;
  if (kind === 'stablecoin') return 'stable';
  if (kind === 'coin') return 'crypto';
  return fallback;
}
