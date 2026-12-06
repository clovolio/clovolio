<script lang="ts">
  import type { AssetClass } from '@clovolio/core';
  import Card from '../lib/ui/Card.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import ClassChip from '../lib/ui/ClassChip.svelte';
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
  import { errorText, kindLabel, sourceLabel, type PlatformKind } from '../lib/labels.ts';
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
    <Card class="alloc-card">
      <h2>
        {data.data.summary.latestMonth
          ? m.allocation_title({ month: fmt.month(data.data.summary.latestMonth) })
          : m.lnw()}
      </h2>
      {#if data.data.summary.allocation.length}
        <AllocationBars rows={data.data.summary.allocation} {base} />
      {:else}
        <p class="help">{m.allocation_empty()}</p>
      {/if}
    </Card>

    <InlineError message={actionError} />

    {#snippet platformCard(p: Platform)}
      <Card class="pcard {p.status === 'closed' ? 'closed' : ''}">
        <div class="phead">
          <span class="pname">
            <strong>{p.name}</strong><Badge>
              {kindLabel(p.kind as PlatformKind)} · {sourceName(p.source)}
            </Badge>{#if p.status === 'closed'}<Badge>{m.closed()}</Badge>{/if}
          </span>
          <span class="num ptotal">
            {data.data?.summary.latestMonth
              ? m.platform_total_month({
                  month: fmt.month(data.data.summary.latestMonth),
                  amount: fmt.money(total(p), base),
                })
              : fmt.money(total(p), base)}
          </span>
          {#if app.isOwner}
            <span class="pacts">
              {#if p.status === 'open'}
                <button type="button" class="act" onclick={() => (adding = p.id)}>
                  {m.add_holding_to({ name: p.name })}
                </button>
                <button type="button" class="act soft" onclick={() => setPlatform(p, 'closed')}>
                  {m.close_platform()}
                </button>
              {:else}
                <button type="button" class="act" onclick={() => setPlatform(p, 'open')}>
                  {m.reopen_platform()}
                </button>
              {/if}
              <Slot name="platform.actions" props={{ platform: p }} />
            </span>
          {/if}
        </div>
        {#if p.holdings.length === 0}<p class="help none">{m.platform_no_holdings()}</p>{/if}
        {#each p.holdings as h (h.id)}
          <div class="hrow" class:sold={h.status === 'sold'}>
            <span class="hname">
              <strong>{h.name}</strong>
              {#if h.tag}<Badge>{h.tag}</Badge>{/if}{#if h.status === 'sold'}
                <Badge>{m.sold()}</Badge>{/if}
            </span>
            <span class="num hval">{h.baseValue ? fmt.money(h.baseValue, base) : '—'}</span>
            <span><ClassChip cls={h.assetClass as AssetClass} /></span>
            <span class="hsub">
              {#if h.amount && h.unit !== base}<span class="num">
                  {fmt.money(h.amount, h.unit)}
                </span>{/if}
              {#if app.isOwner && p.status === 'open'}
                <button
                  type="button"
                  class="act soft small"
                  onclick={() => setHolding(h, h.status === 'open' ? 'sold' : 'open')}
                >
                  {h.status === 'open' ? m.mark_sold() : m.mark_open()}
                </button>
              {/if}
            </span>
          </div>
        {/each}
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
      </Card>
    {/snippet}

    {#each open as p (p.id)}{@render platformCard(p)}{/each}

    {#if closed.length}
      <button
        type="button"
        class="toggle"
        aria-expanded={showClosed}
        onclick={() => (showClosed = !showClosed)}
      >
        {showClosed ? m.hide_closed() : m.show_closed({ count: String(closed.length) })}
      </button>
      {#if showClosed}{#each closed as p (p.id)}{@render platformCard(p)}{/each}{/if}
    {/if}

    {#if app.isOwner}<a class="implink" href="/import">{m.import_link()}</a>{/if}
    {#if app.isOwner}<AddPlatformForm
        onadded={(id) => {
          adding = id;
          void data.load();
        }}
      />{/if}
  {/if}
</section>

<style>
  .page :global(.alloc-card) {
    padding: 16px 18px;
  }
  .page :global(.alloc-card h2) {
    margin-bottom: 12px;
    font-size: 17px;
  }
  .page :global(.pcard) {
    padding: 14px 18px 10px;
  }
  .page :global(.pcard.closed) {
    opacity: 0.6;
  }
  .phead {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 4px 12px;
    align-items: center;
    padding-bottom: 8px;
  }
  .pname {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    min-width: 0;
  }
  .pname strong {
    font-size: 17px;
  }
  .ptotal {
    font-size: 15px;
    font-weight: 700;
    text-align: right;
    white-space: nowrap;
  }
  .pacts {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    gap: 4px 16px;
    align-items: center;
  }
  .act {
    background: none;
    border: 0;
    padding: 4px 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 13px;
    min-height: 44px;
  }
  .soft {
    color: var(--text-3);
    text-decoration: underline;
    font-weight: 400;
  }
  .small {
    font-size: 12px;
  }
  .none {
    margin: 0 0 8px;
  }
  .hrow {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 2px 12px;
    align-items: center;
    border-top: 1px solid var(--line);
    padding: 10px 0 6px;
  }
  .hrow.sold {
    opacity: 0.6;
  }
  .hname {
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .hval {
    text-align: right;
    font-weight: 700;
    font-size: 14px;
    white-space: nowrap;
  }
  .hsub {
    display: flex;
    gap: 10px;
    justify-content: flex-end;
    align-items: center;
    font-size: 12px;
    color: var(--text-3);
    white-space: nowrap;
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
