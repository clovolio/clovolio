<script lang="ts">
  /** "Show totals in": segmented control on desktop, a small menu in the phone header. */
  import Segmented from '../ui/Segmented.svelte';
  import { app } from '../stores/app.svelte.ts';
  import { m } from '../i18n.ts';
  let { variant = 'bar' }: { variant?: 'bar' | 'menu' } = $props();
  const codes = $derived((app.summary?.inCurrencies ?? []).map((c) => c.code));
  const current = $derived(app.shown?.code ?? codes[0] ?? '');
</script>

{#if codes.length > 1 && !app.summary?.masked}
  {#if variant === 'bar'}
    <div class="bar">
      <span class="lbl" id="totals-in">{m.show_totals_in()}</span>
      <Segmented
        label={m.show_totals_in()}
        value={current}
        onchange={(v) => app.setDisplay(v)}
        options={codes.map((c) => ({ value: c, label: c }))}
      />
    </div>
  {:else}
    <select
      class="menu"
      aria-label={m.show_totals_in()}
      value={current}
      onchange={(e) => app.setDisplay(e.currentTarget.value)}
    >
      {#each codes as c (c)}<option value={c}>{c}</option>{/each}
    </select>
  {/if}
{/if}

<style>
  .bar {
    display: flex;
    gap: 10px;
    align-items: center;
    flex-wrap: wrap;
  }
  .lbl {
    font-size: 13px;
    color: var(--text-2);
  }
  /* Phone header: a compact menu on the navy card. */
  .menu {
    position: relative;
    min-height: 44px;
    padding: 0 30px 0 12px;
    border: 1px solid color-mix(in srgb, var(--on-ink) 30%, transparent);
    border-radius: var(--r-pill);
    background: transparent;
    color: var(--on-ink);
    font-weight: 700;
    font-size: 14px;
  }
  .menu option {
    color: var(--ink);
  }
</style>
