/**
 * mountApp: the single entry point (doc 06 §9). The open source build passes the core routes;
 * a downstream build passes core routes plus its own, extra UI slots and feature flags.
 */
import { mount } from 'svelte';
import App from './App.svelte';
import { router } from './router/router.svelte.ts';
import type { RouteDef } from './router/types.ts';
import { slotRegistry, type Slots } from './slots.svelte.ts';
import { app } from './stores/app.svelte.ts';

export interface MountOptions {
  target: HTMLElement;
  routes: readonly RouteDef[];
  slots?: Slots;
  /** Client-side feature flags merged over the server's /api/v1/config features. */
  features?: Record<string, boolean>;
}

export function mountApp(opts: MountOptions) {
  slotRegistry.set(opts.slots ?? {});
  app.extraFeatures = opts.features ?? {};
  router.init(opts.routes);
  return mount(App, { target: opts.target, props: { routes: opts.routes } });
}
