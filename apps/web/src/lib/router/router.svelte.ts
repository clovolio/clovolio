/**
 * A small History API router. Routes come from a code-defined table so
 * downstream builds can add pages from packages.
 */
import { tick } from 'svelte';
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
      const y = this.scroll.get(this.key) ?? 0;
      this.transition(() => {
        this.sync();
        requestAnimationFrame(() => window.scrollTo(0, y));
      });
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
    this.transition(() => {
      this.sync();
      if (!opts.replace) window.scrollTo(0, 0);
    });
  }

  /**
   * Page changes cross-fade (and shared elements such as the net worth card move) with the View
   * Transitions API where the browser has it and the user has not asked for less motion.
   */
  private transition(update: () => void) {
    const doc = document as Document & {
      startViewTransition?: (cb: () => Promise<void>) => { ready: Promise<void> };
    };
    if (!doc.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) {
      update();
      return;
    }
    // The new state is captured right away (a page whose code is still loading shows its
    // placeholder, then fades in): waiting for it would freeze the old page on screen.
    const t = doc.startViewTransition(async () => {
      update();
      await tick();
    });
    // A quick second navigation skips the running transition; the page itself is fine.
    t.ready.catch(() => {});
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
