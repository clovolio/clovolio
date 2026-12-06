/** Core route table (path → page, guard, nav entry). Downstream builds spread this and add their own. */
import type { RouteDef } from './lib/router/types.ts';
import { m } from './lib/i18n.ts';

export const coreRoutes: RouteDef[] = [
  { path: '/setup', guard: 'setup', bare: true, load: () => import('./pages/Setup.svelte') },
  { path: '/login', guard: 'guest', bare: true, load: () => import('./pages/Login.svelte') },
  {
    path: '/invite/:token',
    guard: 'guest',
    bare: true,
    load: () => import('./pages/Invite.svelte'),
  },
  {
    path: '/',
    guard: 'auth',
    load: () => import('./pages/Goals.svelte'),
    nav: { group: 'plan', label: m.nav_goals, icon: 'goals', order: 0, tab: true },
  },
  {
    path: '/goals/new',
    guard: 'owner',
    activeNav: '/',
    load: () => import('./pages/GoalEdit.svelte'),
  },
  {
    path: '/goals/:id',
    guard: 'owner',
    activeNav: '/',
    load: () => import('./pages/GoalEdit.svelte'),
  },
  {
    path: '/checkin',
    guard: 'owner',
    load: () => import('./pages/Checkin.svelte'),
    nav: {
      group: 'plan',
      label: m.nav_checkin,
      icon: 'checkin',
      order: 1,
      tab: true,
      badge: 'due',
    },
  },
  {
    path: '/checkin/review',
    guard: 'owner',
    activeNav: '/checkin',
    load: () => import('./pages/Review.svelte'),
  },
  {
    path: '/checkin/realign',
    guard: 'owner',
    activeNav: '/checkin',
    load: () => import('./pages/Realign.svelte'),
  },
  {
    path: '/buy',
    guard: 'owner',
    load: () => import('./pages/Buy.svelte'),
    nav: {
      group: 'plan',
      label: m.nav_buy,
      tabLabel: m.nav_buy_tab,
      icon: 'buy',
      order: 2,
      tab: true,
    },
  },
  {
    path: '/accounts',
    guard: 'owner',
    load: () => import('./pages/Accounts.svelte'),
    nav: { group: 'money', label: m.nav_accounts, icon: 'accounts', order: 0, tab: true },
  },
  {
    path: '/timeline',
    guard: 'auth',
    load: () => import('./pages/Timeline.svelte'),
    nav: { group: 'money', label: m.nav_timeline, icon: 'timeline', order: 1 },
  },
  {
    path: '/import',
    guard: 'owner',
    activeNav: '/checkin',
    load: () => import('./pages/Import.svelte'),
  },
  {
    path: '/household',
    guard: 'owner',
    load: () => import('./pages/Household.svelte'),
    nav: { group: 'together', label: m.nav_household, icon: 'household', order: 0 },
  },
  {
    path: '/settings',
    guard: 'auth',
    load: () => import('./pages/Settings.svelte'),
    nav: { group: 'app', label: m.nav_settings, icon: 'settings', order: 0 },
  },
];
