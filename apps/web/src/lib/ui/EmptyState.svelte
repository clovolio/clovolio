<script lang="ts">
  import type { Snippet } from 'svelte';
  import Kawung from './Kawung.svelte';
  let { title, text, children }: { title: string; text: string; children?: Snippet } = $props();
</script>

<div class="empty">
  <Kawung size={220} class="motif-bg" />
  <h2>{title}</h2>
  <p class="help">{text}</p>
  {#if children}<div class="acts">{@render children()}</div>{/if}
</div>

<style>
  .empty {
    position: relative;
    overflow: hidden;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: 28px 22px;
    display: flex;
    flex-direction: column;
    gap: 8px;
    align-items: flex-start;
  }
  .empty :global(.motif-bg) {
    position: absolute;
    right: -60px;
    top: -60px;
    opacity: 0.1;
  }
  h2,
  p {
    position: relative;
    margin: 0;
    max-width: 52ch;
  }
  p {
    font-size: 15px;
  }
  .acts {
    position: relative;
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    margin-top: 6px;
  }
</style>
