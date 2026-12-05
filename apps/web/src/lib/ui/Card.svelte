<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    children,
    class: cls = '',
    tag = 'div',
    ...rest
  }: { children: Snippet; class?: string; tag?: string; [k: string]: unknown } = $props();
</script>

<svelte:element this={tag} class="card {cls}" {...rest}>{@render children()}</svelte:element>

<style>
  .card {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
  }
</style>
