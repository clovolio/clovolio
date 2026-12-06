<script lang="ts">
  /** Clovolio mark: a "C" arc resting on a gold base line. `mark` = logo; otherwise a faded motif. */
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
  class="mark {cls}"
  class:inverse
  class:motif={!mark}
>
  <path class="arc" d="M52.3 17.7 A22 22 0 1 0 36 56" />
  <path class="base" d="M36 56 H60" />
</svg>

<style>
  path {
    fill: none;
    stroke-width: var(--mark-w, 11);
    stroke-linecap: round;
  }
  .arc {
    stroke: var(--mark-arc, var(--ink));
  }
  .base {
    stroke: var(--mark-base, var(--gold-deep));
  }
  .inverse {
    --mark-arc: var(--on-ink);
    --mark-base: var(--gold);
  }
  .motif {
    --mark-arc: var(--gold-deep);
    --mark-base: var(--gold-deep);
    --mark-w: 7;
    pointer-events: none;
  }
</style>
