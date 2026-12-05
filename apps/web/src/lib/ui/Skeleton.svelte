<script lang="ts">
  let { h = 16, w = '100%', r = 8 }: { h?: number; w?: string; r?: number } = $props();
</script>

<span class="sk" style:height="{h}px" style:width={w} style:border-radius="{r}px" aria-hidden="true"
></span>

<style>
  .sk {
    display: block;
    background: var(--tint);
  }
</style>
