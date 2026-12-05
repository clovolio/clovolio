<script lang="ts">
  import { ICONS, type IconName } from './icons.ts';
  let { name, size = 20 }: { name: IconName; size?: number } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  aria-hidden="true"
  focusable="false"
  class="icon"
>
  <!-- Static, trusted SVG paths from icons.ts; never user input. -->
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html ICONS[name]}
</svg>

<style>
  .icon {
    flex: none;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .icon :global(.fill) {
    fill: currentColor;
    stroke: none;
  }
</style>
