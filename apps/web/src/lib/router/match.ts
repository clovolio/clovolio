/** Pure route matching and guard logic (unit tested, no DOM). */
import type { Guard, RouteDef } from './types.ts';

interface Compiled {
  route: RouteDef;
  regex: RegExp;
  keys: string[];
}

export function compile(routes: readonly RouteDef[]): Compiled[] {
  return routes.map((route) => {
    const keys: string[] = [];
    const pattern = route.path
      .split('/')
      .map((seg) => {
        if (seg.startsWith(':')) {
          keys.push(seg.slice(1));
          return '([^/]+)';
        }
        return seg.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      })
      .join('/');
    return { route, keys, regex: new RegExp(`^${pattern === '' ? '/' : pattern}/?$`) };
  });
}

export function match(
  compiled: readonly Compiled[],
  pathname: string,
): { route: RouteDef; params: Record<string, string> } | null {
  for (const c of compiled) {
    const m = c.regex.exec(pathname);
    if (!m) continue;
    const params: Record<string, string> = {};
    c.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1]!)));
    return { route: c.route, params };
  }
  return null;
}

export interface GuardState {
  setupRequired: boolean;
  user: { role: 'owner' | 'viewer' } | null;
}

/** Where to send the user instead, or null when the route is allowed. */
export function redirectFor(
  guard: Guard | undefined,
  state: GuardState,
  current: string,
): string | null {
  if (state.setupRequired) return guard === 'setup' ? null : '/setup';
  if (guard === 'setup') return state.user ? '/' : '/login';
  if (guard === 'guest') return state.user ? '/' : null;
  if (!state.user) return guard ? `/login?next=${encodeURIComponent(current)}` : null;
  if (guard === 'owner' && state.user.role !== 'owner') return '/';
  return null;
}

/** Only same-app relative paths are accepted as a post-login target. */
export function safeNext(next: string | null): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}
