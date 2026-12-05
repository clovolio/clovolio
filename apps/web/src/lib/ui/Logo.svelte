<script lang="ts">
  import Kawung from './Kawung.svelte';
  let { inverse = false, size = 32 }: { inverse?: boolean; size?: number } = $props();
</script>

<span class="logo" class:inverse>
  <Kawung mark {inverse} {size} />
  <span class="word">Clovolio</span>
</span>

<style>
  .logo {
    display: inline-flex;
    align-items: center;
    gap: 10px;
  }
  .word {
    font-weight: 800;
    font-size: 21px;
    letter-spacing: -0.01em;
  }
  .inverse .word {
    font-size: 17px;
  }
</style>
