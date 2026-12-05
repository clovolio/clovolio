<script lang="ts">
  /** Kawung motif: four ellipses around a dot. `mark` = logo (with dot); otherwise a faded motif. */
  let {
    size = 32,
    mark = false,
    inverse = false,
    class: cls = '',
  }: { size?: number; mark?: boolean; inverse?: boolean; class?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 72 72"
  aria-hidden="true"
  focusable="false"
  class="kawung {cls}"
  class:inverse
  class:motif={!mark}
>
  <g>
    <ellipse cx="36" cy="18" rx="10" ry="16" />
    <ellipse cx="36" cy="54" rx="10" ry="16" />
    <ellipse cx="18" cy="36" rx="16" ry="10" />
    <ellipse cx="54" cy="36" rx="16" ry="10" />
  </g>
  {#if mark}<circle cx="36" cy="36" r="5" />{/if}
</svg>

<style>
  g {
    fill: none;
    stroke: var(--gold-deep);
    stroke-width: 5;
  }
  circle {
    fill: var(--ink);
  }
  .inverse g {
    stroke: var(--gold);
    stroke-width: 6;
  }
  .inverse circle {
    fill: var(--on-ink);
  }
  .motif {
    pointer-events: none;
  }
</style>
