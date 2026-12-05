<script lang="ts">
  import { Card } from '@clovolio/web';
  import { t } from './text.ts';
  let message = $state('');
  // Downstream routes are not in the generated client types, so plain fetch is used.
  fetch('/api/v1/hello', { credentials: 'same-origin' })
    .then((r) => r.json())
    .then(
      (d: { message: string; platforms: number }) => (message = `${d.message} · ${d.platforms}`),
    );
</script>

<section class="page">
  <h1>{t().title}</h1>
  <Card><p class="msg num">{message}</p></Card>
</section>

<style>
  .msg {
    margin: 0;
    padding: 18px;
  }
</style>
