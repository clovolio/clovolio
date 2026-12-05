import { describe, expect, it } from 'vitest';
import { compile, match, redirectFor, safeNext } from './match.ts';
import type { RouteDef } from './types.ts';

const routes: RouteDef[] = [
  { path: '/', guard: 'auth' },
  { path: '/goals/new', guard: 'owner' },
  { path: '/goals/:id', guard: 'owner' },
  { path: '/login', guard: 'guest' },
  { path: '/setup', guard: 'setup' },
  { path: '/files/a.b' },
];
const c = compile(routes);

describe('match', () => {
  it('matches static and param routes in order', () => {
    expect(match(c, '/')?.route.path).toBe('/');
    expect(match(c, '/goals/new')?.route.path).toBe('/goals/new');
    expect(match(c, '/goals/01ABC')).toMatchObject({
      route: { path: '/goals/:id' },
      params: { id: '01ABC' },
    });
    expect(match(c, '/goals/a%20b')?.params.id).toBe('a b');
    expect(match(c, '/goals/01ABC/')?.route.path).toBe('/goals/:id');
    expect(match(c, '/files/a.b')).not.toBeNull();
    expect(match(c, '/files/aXb')).toBeNull();
    expect(match(c, '/nope')).toBeNull();
  });
});

describe('guards', () => {
  const owner = { role: 'owner' as const };
  const viewer = { role: 'viewer' as const };
  it('sends everything to setup on a fresh server', () => {
    expect(redirectFor('auth', { setupRequired: true, user: null }, '/')).toBe('/setup');
    expect(redirectFor('setup', { setupRequired: true, user: null }, '/setup')).toBeNull();
  });
  it('locks setup once done', () => {
    expect(redirectFor('setup', { setupRequired: false, user: null }, '/setup')).toBe('/login');
    expect(redirectFor('setup', { setupRequired: false, user: owner }, '/setup')).toBe('/');
  });
  it('requires login and remembers where to go', () => {
    expect(redirectFor('auth', { setupRequired: false, user: null }, '/accounts')).toBe(
      '/login?next=%2Faccounts',
    );
    expect(redirectFor('auth', { setupRequired: false, user: viewer }, '/')).toBeNull();
    expect(redirectFor(undefined, { setupRequired: false, user: null }, '/x')).toBeNull();
  });
  it('keeps guests on guest pages and viewers off owner pages', () => {
    expect(redirectFor('guest', { setupRequired: false, user: owner }, '/login')).toBe('/');
    expect(redirectFor('guest', { setupRequired: false, user: null }, '/login')).toBeNull();
    expect(redirectFor('owner', { setupRequired: false, user: viewer }, '/goals/new')).toBe('/');
    expect(redirectFor('owner', { setupRequired: false, user: owner }, '/goals/new')).toBeNull();
  });
  it('only follows same-app next paths', () => {
    expect(safeNext('/accounts')).toBe('/accounts');
    expect(safeNext('//evil.example')).toBe('/');
    expect(safeNext('https://evil.example')).toBe('/');
    expect(safeNext(null)).toBe('/');
  });
});
