import type { NavEntry, NavGroup, RouteDef } from '../router/types.ts';
import { m } from '../i18n.ts';

export interface NavItem extends NavEntry {
  href: string;
}

const GROUPS: NavGroup[] = ['plan', 'money', 'together', 'app'];
export const groupLabel = (g: NavGroup) =>
  ({ plan: m.nav_plan, money: m.nav_money, together: m.nav_together, app: m.nav_app })[g]();

export function navItems(routes: readonly RouteDef[], isOwner: boolean): NavItem[] {
  return routes
    .filter((r) => r.nav && (r.guard !== 'owner' || isOwner))
    .map((r) => ({ ...r.nav!, href: r.nav!.href ?? r.path }));
}

export function grouped(items: NavItem[]) {
  return GROUPS.map((g) => ({
    group: g,
    items: items.filter((i) => i.group === g).sort((a, b) => a.order - b.order),
  })).filter((x) => x.items.length);
}

/** Bottom tabs: up to 4 marked entries, then "More" for the rest (doc 05 §6). */
export function tabs(items: NavItem[]) {
  const ordered = grouped(items).flatMap((g) => g.items);
  const tab = ordered.filter((i) => i.tab).slice(0, 4);
  return { tab, more: ordered.filter((i) => !tab.includes(i)) };
}

export function isActive(item: NavItem, path: string, activeNav?: string): boolean {
  const p = activeNav ?? path;
  return item.href === '/' ? p === '/' : p === item.href || p.startsWith(item.href + '/');
}
