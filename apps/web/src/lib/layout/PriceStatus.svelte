<script lang="ts">
  import { app } from '../stores/app.svelte.ts';
  import { ageText } from '../labels.ts';
  import { m } from '../i18n.ts';
  let { variant = 'side' }: { variant?: 'side' | 'mobile' } = $props();
  // Age of the freshest provider price; stale after an hour (doc 05 §14).
  const age = $derived.by(() => {
    const rates = (app.prices?.rates ?? []).filter((r) => !r.manual);
    return rates.length ? Math.min(...rates.map((r) => r.ageMinutes)) : null;
  });
  const stale = $derived(age === null || age > 60);
  const label = $derived(
    age === null ? m.price_status_none() : m.price_status({ age: ageText(age) }),
  );
</script>

{#if variant === 'side'}
  <a class="ps" href="/settings#prices"><span class="dot" class:stale></span>{label}</a>
{:else}
  <span class="psm"><span class="dot" class:stale></span>{label}</span>
{/if}

<style>
  .ps {
    display: flex;
    gap: 8px;
    align-items: center;
    background: var(--ground);
    border: 1px solid var(--border);
    border-radius: 8px;
    padding: 10px 12px;
    font-size: 13px;
    color: var(--text-2);
    text-decoration: none;
    min-height: 44px;
  }
  .ps:hover {
    border-color: var(--ink);
  }
  .psm {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 11px;
    color: var(--on-ink-2);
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
