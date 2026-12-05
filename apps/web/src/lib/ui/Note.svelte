<script lang="ts">
  import type { Snippet } from 'svelte';
  /** Coaching / info box in the warn tones (doc 05 §7 coach note). */
  let { children, tone = 'warn' }: { children: Snippet; tone?: 'warn' | 'plain' } = $props();
</script>

<div class="note {tone}">{@render children()}</div>

<style>
  .note {
    font-size: 14px;
    border-radius: var(--r-money);
    padding: 10px 12px;
  }
  .warn {
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    color: var(--warn-fg);
  }
  .plain {
    background: var(--surface-2);
    color: var(--text-2);
  }
</style>
