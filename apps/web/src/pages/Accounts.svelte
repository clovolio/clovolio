<script lang="ts">
  import type { AssetClass } from '@clovolio/core';
  import Card from '../lib/ui/Card.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Slot from '../lib/Slot.svelte';
  import AllocationBars from '../lib/features/AllocationBars.svelte';
  import AddHoldingForm from '../lib/features/AddHoldingForm.svelte';
  import AddPlatformForm from '../lib/features/AddPlatformForm.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { Holding, Platform } from '../lib/api/types.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import {
    classLabel,
    errorText,
    kindLabel,
    sourceLabel,
    type PlatformKind,
  } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';
  import { sum } from '@clovolio/core';

  const data = new Loader(async () => {
    const [platforms, summary] = await Promise.all([
      unwrap(api.GET('/api/v1/platforms')),
      unwrap(api.GET('/api/v1/summary')),
    ]);
    return { platforms, summary };
  });

  let showClosed = $state(false);
  let showAddPlatform = $state(false);
  let adding = $state<string | null>(null);
  let actionError = $state<string | null>(null);

  const base = $derived(data.data?.platforms.baseCurrency ?? 'IDR');
  const open = $derived(data.data?.platforms.items.filter((p) => p.status === 'open') ?? []);
  const closed = $derived(data.data?.platforms.items.filter((p) => p.status === 'closed') ?? []);
  const total = (p: Platform) => sum(p.holdings.map((h) => h.baseValue ?? '0'));

  async function act(fn: () => Promise<unknown>) {
    actionError = null;
    try {
      await fn();
      await data.load();
      await app.refreshSummary();
    } catch (e) {
      actionError = errorText(e);
    }
  }
  const setPlatform = (p: Platform, status: 'open' | 'closed') =>
    act(() =>
      unwrap(
        api.PATCH('/api/v1/platforms/{id}', {
          params: { path: { id: p.id } },
          body: { version: p.version, status },
        }),
      ),
    );
  const setHolding = (h: Holding, status: 'open' | 'sold') =>
    act(() =>
      unwrap(
        api.PATCH('/api/v1/holdings/{id}', {
          params: { path: { id: h.id } },
          body: { version: h.version, status },
        }),
      ),
    );
  const sourceName = (id: string) =>
    sourceLabel(id, app.config?.platformSources.find((s) => s.id === id)?.label ?? id);
</script>

<svelte:head><title>{m.accounts_title()} · Clovolio</title></svelte:head>

<section class="page">
  <div>
    <h1>{m.accounts_title()}</h1>
    <p class="sub">{m.accounts_sub()}</p>
  </div>

  {#if data.error}
    <PageError message={data.error} onretry={() => data.load()} />
  {:else if !data.data}
    <Skeleton h={220} r={12} /><Skeleton h={160} r={12} />
  {:else}
    {@const sm = data.data.summary}
    <Card class="alloc-card">
      <div class="ahead">
        <span class="num atotal">{sm.total ? fmt.money(sm.total, base) : m.no_checkin_yet()}</span>
        <span class="help">
          {sm.latestMonth
            ? m.accounts_overview({
                month: fmt.month(sm.latestMonth),
                count: String(open.length),
              })
            : ''}
        </span>
      </div>
      {#if sm.allocation.some((a) => a.pct > 0)}
        <AllocationBars rows={sm.allocation} {base} />
      {:else}
        <p class="help">{m.allocation_empty()}</p>
      {/if}
    </Card>

    <InlineError message={actionError} />

    {#snippet platformRows(p: Platform)}
      <div class="plat" class:closed={p.status === 'closed'}>
        <div class="phead">
          <span class="pname">
            <strong>{p.name}</strong>
            <span class="kind">{kindLabel(p.kind as PlatformKind)} · {sourceName(p.source)}</span>
            {#if p.status === 'closed'}<Badge>{m.closed()}</Badge>{/if}
          </span>
          <span class="num ptotal">{fmt.money(total(p), base)}</span>
          {#if app.isOwner}
            <details class="menu">
              <summary aria-label={m.actions_for({ name: p.name })}>⋯</summary>
              <div class="pop">
                {#if p.status === 'open'}
                  <button type="button" onclick={() => setPlatform(p, 'closed')}>
                    {m.close_platform()}
                  </button>
                {:else}
                  <button type="button" onclick={() => setPlatform(p, 'open')}>
                    {m.reopen_platform()}
                  </button>
                {/if}
                <Slot name="platform.actions" props={{ platform: p }} />
              </div>
            </details>
          {/if}
        </div>
        {#if p.holdings.length === 0}<p class="help none">{m.platform_no_holdings()}</p>{/if}
        {#each p.holdings as h (h.id)}
          <div class="hrow" class:sold={h.status === 'sold'}>
            <span class="hname">
              <strong>{h.name}</strong>
              {#if h.tag}<Badge>{h.tag}</Badge>{/if}{#if h.status === 'sold'}<Badge>
                  {m.sold()}
                </Badge>{/if}
              <span class="hmeta num">
                {classLabel(h.assetClass as AssetClass)}{#if h.amount && h.unit !== base}
                  · {fmt.money(h.amount, h.unit)}{/if}
              </span>
            </span>
            <span class="num hval">{h.baseValue ? fmt.money(h.baseValue, base) : '—'}</span>
            {#if app.isOwner && p.status === 'open'}
              <details class="menu">
                <summary aria-label={m.actions_for({ name: h.name })}>⋯</summary>
                <div class="pop">
                  <button
                    type="button"
                    onclick={() => setHolding(h, h.status === 'open' ? 'sold' : 'open')}
                  >
                    {h.status === 'open' ? m.mark_sold() : m.mark_open()}
                  </button>
                </div>
              </details>
            {/if}
          </div>
        {/each}
        {#if app.isOwner && p.status === 'open' && adding !== p.id}
          <button type="button" class="toggle addh" onclick={() => (adding = p.id)}>
            {m.add_holding_to({ name: p.name })}
          </button>
        {/if}
        {#if adding === p.id}
          <AddHoldingForm
            platformId={p.id}
            baseCurrency={base}
            oncancel={() => (adding = null)}
            onadded={() => {
              adding = null;
              void data.load();
            }}
          />
        {/if}
      </div>
    {/snippet}

    {#if open.length}
      <Card class="list">
        {#each open as p (p.id)}{@render platformRows(p)}{/each}
      </Card>
    {/if}

    {#if closed.length}
      <button
        type="button"
        class="toggle"
        aria-expanded={showClosed}
        onclick={() => (showClosed = !showClosed)}
      >
        {showClosed ? m.hide_closed() : m.show_closed({ count: String(closed.length) })}
      </button>
      {#if showClosed}<Card class="list">
          {#each closed as p (p.id)}{@render platformRows(p)}{/each}
        </Card>{/if}
    {/if}

    {#if app.isOwner}
      {#if showAddPlatform || open.length === 0}
        <AddPlatformForm
          onadded={(id) => {
            adding = id;
            showAddPlatform = false;
            void data.load();
          }}
        />
      {/if}
      <div class="links">
        {#if !showAddPlatform && open.length > 0}
          <button type="button" class="toggle" onclick={() => (showAddPlatform = true)}>
            {m.add_platform_link()}
          </button>
        {/if}
        <a class="implink" href="/import">{m.import_link()}</a>
      </div>
    {/if}
  {/if}
</section>

<style>
  .page :global(.alloc-card) {
    padding: 16px 18px;
  }
  .ahead {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 12px;
    margin-bottom: 12px;
  }
  .atotal {
    font-size: 26px;
    font-weight: 800;
  }
  .page :global(.list) {
    padding: 4px 18px 8px;
  }
  .plat + .plat {
    border-top: 1px solid var(--border);
    margin-top: 6px;
  }
  .plat.closed {
    opacity: 0.75;
  }
  .phead {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 12px 0 6px;
  }
  .pname {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 4px 10px;
  }
  .pname strong {
    font-size: 16px;
  }
  .kind {
    font-size: 12px;
    color: var(--text-3);
  }
  .ptotal {
    font-weight: 700;
    font-size: 14px;
  }
  .none {
    margin: 0 0 8px;
  }
  .hrow {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 0;
    border-top: 1px solid var(--line);
  }
  .hrow.sold {
    opacity: 0.6;
  }
  .hname {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 2px 8px;
  }
  .hmeta {
    flex-basis: 100%;
    font-size: 12px;
    color: var(--text-3);
  }
  .hval {
    font-size: 15px;
    font-weight: 700;
  }
  .menu {
    position: relative;
  }
  .menu summary {
    list-style: none;
    cursor: pointer;
    min-width: 44px;
    min-height: 44px;
    display: grid;
    place-items: center;
    border-radius: var(--r-input);
    font-weight: 800;
    color: var(--text-2);
  }
  .menu summary::-webkit-details-marker {
    display: none;
  }
  .menu summary:hover {
    background: var(--surface-2);
  }
  .pop {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 10;
    min-width: 200px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-input);
    box-shadow: var(--shadow-card);
    padding: 4px;
    display: flex;
    flex-direction: column;
  }
  .pop :global(button) {
    background: none;
    border: 0;
    text-align: left;
    padding: 10px 12px;
    min-height: 44px;
    border-radius: 6px;
    color: var(--ink);
    font-weight: 600;
  }
  .pop :global(button:hover) {
    background: var(--surface-2);
  }
  .links {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 20px;
  }
  .implink {
    align-self: flex-start;
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  .toggle {
    align-self: flex-start;
    background: none;
    border: 0;
    padding: 4px 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 14px;
    min-height: 44px;
  }
</style>
