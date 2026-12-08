<script lang="ts">
  /**
   * Price freshness, shown only when it matters: prices over two hours old, or none from a source.
   * Fresh prices stay quiet; Settings → Prices always shows their age.
   */
  import { app } from '../stores/app.svelte.ts';
  import { ageText } from '../labels.ts';
  import { priceFreshness } from '../price-status.ts';
  import { m } from '../i18n.ts';
  let { variant = 'side' }: { variant?: 'side' | 'mobile' } = $props();
  const f = $derived(app.prices ? priceFreshness(app.prices.rates) : null);
  const label = $derived(
    !f ? '' : f.age === null ? m.price_status_none() : m.price_status({ age: ageText(f.age) }),
  );
</script>

{#if f?.show}
  {#if variant === 'side'}
    <a class="ps" href="/settings?section=prices"><span class="dot stale"></span>{label}</a>
  {:else}
    <a class="psm" href="/settings?section=prices"><span class="dot stale"></span>{label}</a>
  {/if}
{/if}

<style>
  .ps {
    display: flex;
    gap: 8px;
    align-items: center;
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--warn-fg);
    text-decoration: none;
    min-height: 44px;
  }
  .ps:hover {
    border-color: var(--warn-fg);
  }
  .psm {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--on-ink-2);
    text-decoration: none;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--live);
    flex: none;
  }
  .stale {
    background: var(--warn-fg);
  }
  .psm .stale {
    background: var(--gold);
  }
</style>
