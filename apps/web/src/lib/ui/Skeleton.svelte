<script lang="ts">
  let { h = 16, w = '100%', r = 8 }: { h?: number; w?: string; r?: number } = $props();
</script>

<span class="sk" style:height="{h}px" style:width={w} style:border-radius="{r}px" aria-hidden="true"
></span>

<style>
  /* A soft light sweep while content loads (off with reduced motion). */
  .sk {
    display: block;
    background: linear-gradient(
        90deg,
        transparent 0%,
        color-mix(in srgb, var(--surface) 55%, transparent) 50%,
        transparent 100%
      )
      no-repeat var(--tint);
    background-size: 50% 100%;
    animation: sweep 1.3s ease-in-out infinite;
  }
  @keyframes sweep {
    from {
      background-position: -100% 0;
    }
    to {
      background-position: 200% 0;
    }
  }
</style>
