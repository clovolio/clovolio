<script lang="ts">
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import Button from '../lib/ui/Button.svelte';
  import { m } from '../lib/i18n.ts';
</script>

<svelte:head><title>{m.not_found_title()} · Clovolio</title></svelte:head>

<section class="page">
  <EmptyState title={m.not_found_title()} text={m.not_found_text()}>
    <Button href="/">{m.go_home()}</Button>
  </EmptyState>
</section>
