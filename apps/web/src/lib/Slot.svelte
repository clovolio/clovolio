<script lang="ts">
  import { slotRegistry, type SlotName } from './slots.svelte.ts';
  let { name, props = {} }: { name: SlotName; props?: Record<string, unknown> } = $props();
</script>

{#each slotRegistry.get(name) as C, i (i)}<C {...props} />{/each}
