<script lang="ts">
  import type { Snippet } from 'svelte';
  let { tone, children }: { tone?: 'ok' | 'bad' | undefined; children: Snippet } = $props();
</script>

<span class="chip num {tone ?? ''}">{@render children()}</span>

<style>
  .chip {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--border);
    border-radius: var(--r-pill);
    padding: 6px 12px;
    font-size: 13px;
    white-space: nowrap;
  }
  .ok {
    background: var(--ok-bg);
    border-color: var(--ok-bg);
    color: var(--ok-fg);
  }
  .bad {
    background: var(--bad-bg);
    border-color: var(--bad-border);
    color: var(--bad-fg);
  }
</style>
