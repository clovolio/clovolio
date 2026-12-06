<script lang="ts">
  /** "Show totals in": segmented control on desktop, gold-on-navy pills in the phone header. */
  import Segmented from '../ui/Segmented.svelte';
  import { app } from '../stores/app.svelte.ts';
  import { m } from '../i18n.ts';
  let { variant = 'bar' }: { variant?: 'bar' | 'pills' } = $props();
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
    <div class="pills" role="group" aria-label={m.show_totals_in()}>
      {#each codes as c (c)}
        <button type="button" aria-pressed={c === current} onclick={() => app.setDisplay(c)}>
          {c}
        </button>
      {/each}
    </div>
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
  .pills {
    position: relative;
    display: flex;
    gap: 6px;
    margin-top: 12px;
    overflow-x: auto;
    scrollbar-width: none;
  }
  .pills::-webkit-scrollbar {
    display: none;
  }
  .pills button {
    flex: none;
    border: 1px solid rgba(255, 255, 255, 0.25);
    background: transparent;
    color: var(--on-ink);
    border-radius: var(--r-pill);
    padding: 6px 14px;
    min-height: 44px;
    font-weight: 700;
    font-size: 13px;
  }
  .pills button[aria-pressed='true'] {
    background: var(--gold);
    border-color: var(--gold);
    color: var(--ink);
  }
</style>
