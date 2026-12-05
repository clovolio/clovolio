<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    tone = 'neutral',
    children,
  }: { tone?: 'ok' | 'bad' | 'neutral' | 'due'; children: Snippet } = $props();
</script>

<span class="badge {tone}">
  {#if tone === 'due'}<span class="dot" aria-hidden="true"></span>{/if}{@render children()}
</span>

<style>
  .badge {
    display: inline-flex;
    align-items: center;
    gap: 5px;
    font-size: 12px;
    font-weight: 700;
    padding: 3px 9px;
    border-radius: var(--r-pill);
    white-space: nowrap;
  }
  .ok {
    background: var(--ok-bg);
    color: var(--ok-fg);
  }
  .bad {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .neutral {
    background: var(--neutral-bg);
    color: var(--neutral-fg);
  }
  .due {
    background: var(--ink);
    color: var(--on-ink);
    font-size: 11px;
    padding: 2px 8px;
  }
  .dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    background: var(--gold);
  }
</style>
