import type { Component } from 'svelte';
import type { IconName } from '../ui/icons.ts';

export type Guard = 'auth' | 'owner' | 'guest' | 'setup';
export type NavGroup = 'plan' | 'money' | 'together' | 'app';

export interface NavEntry {
  group: NavGroup;
  /** Translated label (called at render time so the locale applies). */
  label: () => string;
  icon: IconName;
  /** Sort order inside the group. */
  order: number;
  /** Show as a bottom tab on phones (max 4; the 5th tab is "More"). */
  tab?: boolean;
  /** Short label for the bottom tab. */
  tabLabel?: () => string;
  /** Path the nav item opens when the route has params. */
  href?: string;
  badge?: 'due';
}

// Pages may or may not take `params`.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PageModule = { default: Component<any> };

export interface RouteDef {
  /** '/goals/:id' style pattern. */
  path: string;
  /** The page component, or `load` for a lazily loaded one. */
  page?: Component<{ params: Record<string, string> }>;
  load?: () => Promise<PageModule>;
  guard?: Guard;
  nav?: NavEntry;
  /** Which nav entry is active for this route (e.g. goal edit → '/'). */
  activeNav?: string;
  /** Render without the app shell (login, setup). */
  bare?: boolean;
}
