/** Live hints while someone chooses a password or passphrase. Advice only: the server checks the minimum. */

export type StrengthLevel = 'weak' | 'medium' | 'strong';
export interface Strength {
  level: StrengthLevel;
  /** True when it is shorter than the minimum, so it will be refused. */
  short: boolean;
}

const KINDS = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/];

export function passwordStrength(value: string, min: number): Strength | null {
  if (!value) return null;
  if (value.length < min) return { level: 'weak', short: true };
  const kinds = KINDS.filter((k) => k.test(value)).length;
  const oneChar = /^(.)\1*$/.test(value);
  if (oneChar) return { level: 'weak', short: false };
  if (value.length >= 16 || (value.length >= 12 && kinds >= 3)) {
    return { level: 'strong', short: false };
  }
  if (kinds >= 2 || value.length >= 12) return { level: 'medium', short: false };
  return { level: 'weak', short: false };
}

/** Null while the confirm field is empty or still being typed (a prefix of the first). */
export function matchState(value: string, confirm: string): 'match' | 'mismatch' | null {
  if (!confirm) return null;
  if (confirm === value) return 'match';
  if (value.startsWith(confirm)) return null;
  return 'mismatch';
}
