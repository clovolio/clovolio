/** Server-side text for emails and push (same wording as the app's en/id messages). */
type Lang = 'en' | 'id';
type Vars = Record<string, string>;

const S = {
  footer: {
    en: 'Sent by your Clovolio server, {server}.',
    id: 'Dikirim oleh server Clovolio kamu, {server}.',
  },
  invite_subject: {
    en: '{name} invited you to Clovolio',
    id: '{name} mengundangmu ke Clovolio',
  },
  invite_heading: { en: 'You are invited', id: 'Kamu diundang' },
  invite_line1: {
    en: '{name} shares their goals with you on {server}.',
    id: '{name} berbagi tujuan denganmu di {server}.',
  },
  invite_line2: {
    en: 'The link works once and expires in 24 hours.',
    id: 'Tautan ini hanya bisa dipakai sekali dan berlaku 24 jam.',
  },
  invite_button: { en: 'Accept the invite', id: 'Terima undangan' },
  monthly_subject: { en: 'Time for your {month} check-in', id: 'Saatnya check-in {month}' },
  monthly_line1: {
    en: 'A few minutes to update your numbers, and Clovolio tells you whether every goal is still safe.',
    id: 'Beberapa menit untuk memperbarui angkamu, lalu Clovolio memberi tahu apakah semua tujuan masih aman.',
  },
  monthly_button: { en: 'Start check-in', id: 'Mulai check-in' },
  weekly_subject: { en: 'Your goals this week', id: 'Tujuanmu minggu ini' },
  weekly_safe: { en: 'All floors are safe.', id: 'Semua batas bawah aman.' },
  weekly_broken: {
    en: '{name} is below its floor. Realign before buying anything volatile.',
    id: '{name} di bawah batas bawahnya. Selaraskan dulu sebelum membeli aset yang naik-turun.',
  },
  weekly_cooling: {
    en: 'Waiting for your decision: {what}.',
    id: 'Menunggu keputusanmu: {what}.',
  },
  open_button: { en: 'Open Clovolio', id: 'Buka Clovolio' },
  cooling_subject: { en: 'Cooling off ended: {what}', id: 'Masa jeda selesai: {what}' },
  cooling_line1: {
    en: 'Your 48 hours are up. Do you still want {what}?',
    id: '48 jam sudah lewat. Masih mau {what}?',
  },
  cooling_button: { en: 'Decide now', id: 'Putuskan sekarang' },
  floor_subject: { en: 'A floor broke: {name}', id: 'Batas bawah tembus: {name}' },
  floor_line1: {
    en: 'In the {month} check-in, {name} went below its floor.',
    id: 'Di check-in {month}, {name} turun di bawah batas bawahnya.',
  },
} satisfies Record<string, Record<Lang, string>>;

export type StringKey = keyof typeof S;

export function t(lang: string, key: StringKey, vars: Vars = {}): string {
  const l: Lang = lang === 'id' ? 'id' : 'en';
  return S[key][l].replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? '');
}
