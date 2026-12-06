<script lang="ts">
  import type { Snippet } from 'svelte';
  import Icon from '../ui/Icon.svelte';
  import Logo from '../ui/Logo.svelte';
  import Mark from '../ui/Mark.svelte';
  import Badge from '../ui/Badge.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import Slot from '../Slot.svelte';
  import NetWorthCard from './NetWorthCard.svelte';
  import CurrencyPills from './CurrencyPills.svelte';
  import PriceStatus from './PriceStatus.svelte';
  import WarningBanner from './WarningBanner.svelte';
  import UpgradeBanner from './UpgradeBanner.svelte';
  import { grouped, groupLabel, isActive, navItems, tabs, type NavItem } from './nav.ts';
  import type { RouteDef } from '../router/types.ts';
  import { navigate, router } from '../router/router.svelte.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  import { addMonths } from '@clovolio/core';

  let { routes, children }: { routes: readonly RouteDef[]; children: Snippet } = $props();
  let moreOpen = $state(false);

  const items = $derived(navItems(routes, app.isOwner));
  const groups = $derived(grouped(items));
  const bottom = $derived(tabs(items));
  const activeNav = $derived(router.route?.activeNav);
  const due = $derived(!!app.summary?.due && app.isOwner);
  const today = new Date().toISOString().slice(0, 10);
  const nextCheckin = $derived(app.summary ? `${addMonths(app.summary.currentMonth, 1)}-01` : null);
  const moreActive = $derived(bottom.more.some((i) => isActive(i, router.path, activeNav)));

  async function logout() {
    moreOpen = false;
    await app.logout();
    navigate('/login');
  }
  const badgeOn = (i: NavItem) => i.badge === 'due' && due;
</script>

<a class="skip" href="#main">{m.skip_to_content()}</a>
{#if app.config?.httpWarning && app.isOwner}<WarningBanner />{/if}
{#if app.isOwner}<UpgradeBanner />{/if}

<div class="shell">
  <aside class="side">
    <div class="brand"><Logo /></div>
    <NetWorthCard />
    <nav aria-label={m.nav_main()}>
      {#each groups as g (g.group)}
        <span class="sec">{groupLabel(g.group)}</span>
        {#each g.items as i (i.href)}
          <a
            class="nav"
            href={i.href}
            aria-current={isActive(i, router.path, activeNav) ? 'page' : undefined}
          >
            <Icon name={i.icon} />
            <span class="grow">{i.label()}</span>
            {#if badgeOn(i)}<Badge tone="due">{m.due()}</Badge>{/if}
          </a>
        {/each}
      {/each}
      <Slot name="nav.extra" />
    </nav>
    <div class="foot">
      <PriceStatus />
      <div class="edition">
        <strong>{m.edition_line({ version: app.config?.version ?? '' })}</strong>
        {#if due && app.summary}<span>
            {m.checkin_due_now({ month: fmt.month(app.summary.currentMonth) })}
          </span>{:else if nextCheckin}<span>
            {m.next_checkin({ date: fmt.date(nextCheckin) })}
          </span>{/if}
      </div>
      <button type="button" class="nav small" onclick={logout}>
        <Icon name="logout" /><span>{m.log_out()}</span>
      </button>
    </div>
  </aside>

  <main id="main" class="main" tabindex="-1">
    <div class="mhead">
      <div class="mtop"><Logo inverse size={24} /><PriceStatus variant="mobile" /></div>
      <NetWorthCard variant="mobile" />
      <CurrencyPills variant="pills" />
      <Mark size={160} class="mhead-motif" />
    </div>
    <div class="inner">
      <div class="topbar"><span>{fmt.date(today, true)}</span><CurrencyPills /></div>
      {#if !app.online}<p class="offline" role="status">{m.offline_bar()}</p>{/if}
      <!-- Offline: every input and button in the page is disabled until the connection is back. -->
      <fieldset class="page-fs" disabled={!app.online}>
        {@render children()}
      </fieldset>
    </div>
  </main>
</div>

<nav class="bnav" aria-label={m.nav_main()}>
  {#each bottom.tab as i (i.href)}
    <a href={i.href} aria-current={isActive(i, router.path, activeNav) ? 'page' : undefined}>
      <span class="ic">
        <Icon name={i.icon} size={22} />{#if badgeOn(i)}<span class="dot">
            <span class="sr-only">{m.due()}</span>
          </span>{/if}
      </span>
      {(i.tabLabel ?? i.label)()}
    </a>
  {/each}
  <button
    type="button"
    aria-haspopup="dialog"
    aria-expanded={moreOpen}
    aria-current={moreActive ? 'page' : undefined}
    onclick={() => (moreOpen = true)}
  >
    <span class="ic"><Icon name="more" size={22} /></span>{m.nav_more()}
  </button>
</nav>

<Sheet bind:open={moreOpen} label={m.more_sheet()}>
  {#each bottom.more as i (i.href)}
    <a
      class="nav"
      href={i.href}
      onclick={() => (moreOpen = false)}
      aria-current={isActive(i, router.path, activeNav) ? 'page' : undefined}
    >
      <Icon name={i.icon} /><span class="grow">{i.label()}</span>
    </a>
  {/each}
  <Slot name="nav.extra" />
  <button type="button" class="nav" onclick={logout}>
    <Icon name="logout" /><span>{m.log_out()}</span>
  </button>
  <p class="sheet-foot">{m.edition_line({ version: app.config?.version ?? '' })}</p>
</Sheet>

<style>
  .skip {
    position: absolute;
    left: 8px;
    top: -60px;
    z-index: 100;
    background: var(--ink);
    color: var(--on-ink);
    padding: 10px 14px;
    border-radius: 8px;
  }
  .skip:focus {
    top: 8px;
  }
  .shell {
    min-height: 100dvh;
    display: flex;
  }
  .side {
    flex: 0 0 256px;
    background: var(--surface);
    border-right: 1px solid var(--border);
    padding: 20px 14px;
    display: flex;
    flex-direction: column;
    gap: 6px;
    position: sticky;
    top: 0;
    height: 100dvh;
    overflow-y: auto;
  }
  .side > :global(*) {
    flex-shrink: 0;
  }
  .brand {
    padding: 0 8px 10px;
  }
  .side nav {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .sec {
    font-size: 12px;
    font-weight: 700;
    color: var(--text-4);
    padding: 14px 12px 4px;
  }
  .nav {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    text-align: left;
    border: 0;
    border-radius: 8px;
    padding: 10px 12px;
    min-height: 44px;
    font-weight: 600;
    font-size: 15px;
    background: transparent;
    color: var(--text-2);
    text-decoration: none;
    transition:
      background var(--t-hover),
      color var(--t-hover);
  }
  .nav:hover {
    background: var(--tint);
    color: var(--ink);
  }
  .nav[aria-current='page'] {
    background: var(--ink);
    color: var(--on-ink);
    box-shadow: inset 3px 0 0 var(--gold);
  }
  .grow {
    flex: 1;
  }
  .small {
    font-size: 14px;
  }
  .foot {
    margin-top: auto;
    padding-top: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .edition {
    background: var(--ground);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--text-2);
    display: flex;
    flex-direction: column;
  }
  .edition strong {
    color: var(--ink);
  }
  .page-fs {
    border: 0;
    margin: 0;
    padding: 0;
    min-width: 0;
  }
  .offline {
    margin: 0 0 12px;
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    color: var(--warn-fg);
    border-radius: 10px;
    padding: 10px 12px;
    font-size: 14px;
  }
  .main {
    flex: 1 1 600px;
    min-width: 0;
    padding: 18px 28px 64px;
    outline: none;
  }
  .inner {
    max-width: 1040px;
    margin: 0 auto;
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
  .topbar {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    padding-bottom: 14px;
    border-bottom: 1px solid var(--border);
    font-size: 14px;
    color: var(--text-2);
  }
  .mhead,
  .bnav {
    display: none;
  }
  .sheet-foot {
    margin: 6px 12px 0;
    font-size: 13px;
    color: var(--text-2);
  }
  @media (max-width: 760px) {
    .side,
    .topbar {
      display: none;
    }
    .main {
      padding: 12px 14px calc(96px + env(safe-area-inset-bottom));
    }
    .mhead {
      display: block;
      position: relative;
      overflow: hidden;
      background: var(--ink);
      border-radius: 16px;
      padding: 14px 16px;
      margin-bottom: 20px;
      box-shadow: var(--shadow-header);
    }
    .mhead :global(.nw) {
      padding: 12px 0 0;
      border-radius: 0;
      background: transparent;
    }
    .mhead :global(.nw-motif) {
      display: none;
    }
    .mhead :global(.mhead-motif) {
      position: absolute;
      right: -50px;
      top: -40px;
      opacity: 0.18;
    }
    .mhead :global(.mhead-motif path) {
      stroke: var(--gold);
    }
    .mtop {
      color: var(--on-ink);
      position: relative;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 8px;
    }
    .bnav {
      display: flex;
      position: fixed;
      left: 0;
      right: 0;
      bottom: 0;
      z-index: var(--z-bnav);
      background: var(--surface);
      border-top: 1px solid var(--border);
      box-shadow: var(--shadow-bnav);
      padding: 6px 6px calc(6px + env(safe-area-inset-bottom));
    }
    .bnav a,
    .bnav button {
      flex: 1;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 3px;
      border: 0;
      background: none;
      color: var(--text-3);
      font-size: 11px;
      font-weight: 700;
      padding: 6px 2px;
      min-height: 54px;
      border-radius: 10px;
      text-decoration: none;
      text-align: center;
    }
    .bnav [aria-current='page'] {
      background: var(--tint);
      color: var(--ink);
    }
    .ic {
      position: relative;
      display: inline-flex;
    }
    .dot {
      position: absolute;
      top: -3px;
      right: -6px;
      width: 9px;
      height: 9px;
      border-radius: 50%;
      background: var(--gold);
      border: 2px solid var(--surface);
    }
  }
</style>
