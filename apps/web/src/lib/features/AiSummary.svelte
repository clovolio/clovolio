<script lang="ts">
  /** The month's AI summary on the timeline (owners, when the server has a key and it is on). */
  import Button from '../ui/Button.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { errorText } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let { month }: { month: string } = $props();
  let text = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let enabled = $state(false);

  $effect(() => {
    const mo = month;
    void Promise.all([
      unwrap(api.GET('/api/v1/ai/settings')),
      unwrap(api.GET('/api/v1/checkins/{month}/summary', { params: { path: { month: mo } } })),
    ])
      .then(([s, r]) => {
        enabled = s.enabled;
        text = r.summary?.text ?? null;
      })
      .catch((e) => (error = errorText(e)));
  });

  async function write() {
    busy = true;
    error = null;
    try {
      text = (
        await unwrap(api.POST('/api/v1/checkins/{month}/summary', { params: { path: { month } } }))
      ).text;
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

{#if enabled || text}
  <div class="ai">
    <strong>{m.ai_card_title({ month: fmt.month(month, true) })}</strong>
    <p>{text ?? m.ai_card_empty()}</p>
    <InlineError message={error} />
    {#if enabled}
      <div>
        <Button variant="ghost" loading={busy} onclick={write}>
          {text ? m.ai_rewrite() : m.ai_write()}
        </Button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .ai {
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    color: var(--warn-fg);
    border-radius: 12px;
    padding: 14px 16px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  p {
    margin: 0;
    font-size: 15px;
    line-height: 1.55;
  }
</style>
