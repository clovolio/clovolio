<script lang="ts">
  /**
   * "⋯" menu for rarer actions on a row. Built on <details>, so it opens with the keyboard and is
   * announced as expandable; it closes again once an action is picked.
   */
  import type { Snippet } from 'svelte';
  let { label, children }: { label: string; children: Snippet } = $props();
  let el = $state<HTMLDetailsElement>();
</script>

<details class="menu" bind:this={el}>
  <summary aria-label={label}>⋯</summary>
  <!-- Clicks bubble here after the action's own handler; only closes the menu. -->
  <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
  <div class="pop" onclick={() => el && (el.open = false)}>{@render children()}</div>
</details>

<style>
  .menu {
    position: relative;
  }
  summary {
    list-style: none;
    cursor: pointer;
    min-width: 44px;
    min-height: 44px;
    display: grid;
    place-items: center;
    border-radius: var(--r-input);
    font-weight: 800;
    color: var(--text-2);
  }
  summary::-webkit-details-marker {
    display: none;
  }
  summary:hover {
    background: var(--surface-2);
  }
  .pop {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 10;
    min-width: 200px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-input);
    box-shadow: var(--shadow-card);
    padding: 4px;
    display: flex;
    flex-direction: column;
  }
  .pop :global(button) {
    background: none;
    border: 0;
    text-align: left;
    padding: 10px 12px;
    min-height: 44px;
    border-radius: 6px;
    color: var(--ink);
    font-weight: 600;
  }
  .pop :global(button:hover) {
    background: var(--surface-2);
  }
</style>
