<script lang="ts">
  import { m } from '../i18n.ts';
  import Button from './Button.svelte';
  let { message, onretry }: { message: string; onretry: () => void } = $props();
</script>

<div class="perr" role="alert">
  <h2>{m.error_page_title()}</h2>
  <p>{message}</p>
  <div class="acts"><Button onclick={onretry}>{m.retry()}</Button></div>
</div>

<style>
  .perr {
    background: var(--surface);
    border: 1px solid var(--bad-border);
    border-radius: var(--r-card);
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  p {
    margin: 0;
    color: var(--text-2);
  }
</style>
