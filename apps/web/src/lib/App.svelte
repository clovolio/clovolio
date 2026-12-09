<script lang="ts">
  import type { Component } from 'svelte';
  import AppShell from './layout/AppShell.svelte';
  import PageError from './ui/PageError.svelte';
  import Skeleton from './ui/Skeleton.svelte';
  import NotFound from '../pages/NotFound.svelte';
  import type { RouteDef } from './router/types.ts';
  import { redirectFor } from './router/match.ts';
  import { navigate, router } from './router/router.svelte.ts';
  import { app } from './stores/app.svelte.ts';
  import { errorText } from './labels.ts';
  import { ApiError } from './api/client.ts';
  import { getLocale, setLocale } from './i18n.ts';

  let { routes }: { routes: readonly RouteDef[] } = $props();

  let bootError = $state<string | null>(null);
  // The loaded page and the route it belongs to: a page only renders for its own route, so the
  // previous page never re-mounts under the next URL while the next page is loading.
  // Raw state: the route is compared by identity, which a deep proxy would break.
  let loaded = $state.raw<{
    route: RouteDef;
    Page: Component<{ params: Record<string, string> }>;
  } | null>(null);
  const Page = $derived(loaded && loaded.route === router.route ? loaded.Page : null);
  let loadedFor: RouteDef | null = null;
  let pageError = $state<string | null>(null);

  // The server may be restarting (an upgrade, or a reload while developing): try again a few
  // times before showing the error.
  const transient = (e: unknown) =>
    e instanceof ApiError && (e.status === 0 || (e.status >= 502 && e.status <= 504));
  async function boot(attempt = 0) {
    bootError = null;
    try {
      await app.boot();
    } catch (e) {
      if (attempt < 5 && transient(e)) {
        setTimeout(() => void boot(attempt + 1), 1000 * (attempt + 1));
        return;
      }
      bootError = errorText(e);
    }
  }
  boot();

  // The user's saved language wins over the browser's (setLocale reloads once if it differs).
  $effect(() => {
    const lang = app.me?.user.language;
    if (lang && lang !== getLocale()) setLocale(lang as 'en' | 'id');
  });
  $effect(() => {
    document.documentElement.lang = getLocale();
  });

  // Guards.
  $effect(() => {
    if (!app.ready || !app.config) return;
    const to = redirectFor(
      router.route?.guard,
      { setupRequired: app.config.setupRequired, user: app.me?.user ?? null },
      router.path + router.search,
    );
    if (to && to !== router.path + router.search) navigate(to, { replace: true });
  });

  // Lazy pages.
  $effect(() => {
    const r = router.route;
    if (!r || r === loadedFor) return;
    loadedFor = r;
    pageError = null;
    if (r.load) {
      r.load()
        .then((mod) => {
          if (loadedFor === r) loaded = { route: r, Page: mod.default };
        })
        // The page's code could not be fetched (offline, or a new version replaced it).
        .catch((e) => {
          if (loadedFor === r) pageError = errorText(e);
        });
    } else if (r.page) {
      loaded = { route: r, Page: r.page };
    }
  });

  // Move focus to the main region after navigation (screen readers).
  let first = true;
  $effect(() => {
    void router.path;
    if (first) {
      first = false;
      return;
    }
    queueMicrotask(() => document.getElementById('main')?.focus({ preventScroll: true }));
  });

  const allowed = $derived(
    app.ready &&
      app.config &&
      !redirectFor(
        router.route?.guard,
        { setupRequired: app.config.setupRequired, user: app.me?.user ?? null },
        router.path,
      ),
  );
</script>

{#if bootError}
  <div class="boot"><PageError message={bootError} onretry={() => boot()} /></div>
{:else if !app.ready}
  <div class="boot" aria-busy="true">
    <Skeleton h={28} w="40%" /><Skeleton h={120} /><Skeleton h={120} />
  </div>
{:else if !router.route}
  {#if app.me}<AppShell {routes}><NotFound /></AppShell>{:else}<div class="boot">
      <NotFound />
    </div>{/if}
{:else if allowed}
  {#if router.route.bare}
    {#if Page}<Page params={router.params} />{/if}
  {:else}
    <AppShell {routes}>
      {#if Page}{#key router.path + router.search}<Page
            params={router.params}
          />{/key}{:else if pageError}<PageError
          message={pageError}
          onretry={() => location.reload()}
        />{:else}<div class="pageload" aria-busy="true">
          <Skeleton h={28} w="40%" /><Skeleton h={120} r={12} /><Skeleton h={120} r={12} />
        </div>{/if}
    </AppShell>
  {/if}
{/if}

<style>
  .pageload {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  .boot {
    max-width: 720px;
    margin: 40px auto;
    padding: 0 16px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
</style>
