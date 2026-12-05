<script lang="ts">
  let { message }: { message: string | null | undefined } = $props();
</script>

{#if message}<p class="err" role="alert">{message}</p>{/if}

<style>
  .err {
    margin: 0;
    font-size: 14px;
    background: var(--bad-bg);
    border: 1px solid var(--bad-border);
    color: var(--bad-fg);
    border-radius: var(--r-money);
    padding: 10px 12px;
  }
</style>
