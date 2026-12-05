<script lang="ts">
  import type { Snippet } from 'svelte';
  let {
    open = $bindable(false),
    label,
    children,
  }: { open?: boolean; label: string; children: Snippet } = $props();
  let panel = $state<HTMLDivElement>();
  $effect(() => {
    if (open) panel?.querySelector<HTMLElement>('a,button')?.focus();
  });
</script>

<svelte:window onkeydown={(e) => open && e.key === 'Escape' && (open = false)} />

{#if open}
  <div class="scrim" role="presentation" onclick={() => (open = false)}></div>
  <div class="panel" role="dialog" aria-modal="true" aria-label={label} bind:this={panel}>
    <div class="grab" aria-hidden="true"></div>
    {@render children()}
  </div>
{/if}

<style>
  .scrim {
    position: fixed;
    inset: 0;
    z-index: var(--z-sheet);
    background: var(--scrim);
  }
  .panel {
    position: fixed;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: calc(var(--z-sheet) + 1);
    background: var(--surface);
    border-radius: var(--r-sheet) var(--r-sheet) 0 0;
    padding: 10px 14px calc(18px + env(safe-area-inset-bottom));
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .grab {
    width: 40px;
    height: 4px;
    border-radius: 2px;
    background: var(--border-strong);
    margin: 0 auto 8px;
  }
</style>
