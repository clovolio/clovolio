/**
 * A small History API router (doc 06 §9). Routes come from a code-defined table so
 * downstream builds can add pages from packages.
 */
import { compile, match } from './match.ts';
import type { RouteDef } from './types.ts';

type Compiled = ReturnType<typeof compile>;

class RouterState {
  path = $state('/');
  search = $state('');
  params = $state<Record<string, string>>({});
  route = $state<RouteDef | null>(null);
  private compiled: Compiled = [];
  private scroll = new Map<number, number>();
  private key = 0;

  init(routes: readonly RouteDef[]) {
    this.compiled = compile(routes);
    this.key = (history.state as { k?: number } | null)?.k ?? Date.now();
    history.replaceState({ k: this.key }, '');
    if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
    window.addEventListener('popstate', (e) => {
      this.scroll.set(this.key, window.scrollY);
      this.key = (e.state as { k?: number } | null)?.k ?? Date.now();
      this.sync();
      const y = this.scroll.get(this.key) ?? 0;
      requestAnimationFrame(() => window.scrollTo(0, y));
    });
    document.addEventListener('click', (e) => this.onClick(e));
    this.sync();
  }

  get query(): URLSearchParams {
    return new URLSearchParams(this.search);
  }

  navigate(to: string, opts: { replace?: boolean } = {}) {
    const url = new URL(to, location.origin);
    if (url.origin !== location.origin) {
      location.assign(to);
      return;
    }
    this.scroll.set(this.key, window.scrollY);
    if (!opts.replace) this.key = Date.now();
    history[opts.replace ? 'replaceState' : 'pushState'](
      { k: this.key },
      '',
      url.pathname + url.search + url.hash,
    );
    this.sync();
    if (!opts.replace) window.scrollTo(0, 0);
  }

  private sync() {
    this.path = location.pathname;
    this.search = location.search;
    const m = match(this.compiled, location.pathname);
    this.route = m?.route ?? null;
    this.params = m?.params ?? {};
  }

  private onClick(e: MouseEvent) {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
      return;
    const a = (e.target as Element | null)?.closest('a');
    if (!a || a.target || a.hasAttribute('download') || a.getAttribute('rel') === 'external')
      return;
    const href = a.getAttribute('href');
    if (!href || href.startsWith('#') || /^[a-z]+:/i.test(href)) return;
    e.preventDefault();
    this.navigate(href);
  }
}

export const router = new RouterState();
export const navigate = (to: string, opts?: { replace?: boolean }) => router.navigate(to, opts);
