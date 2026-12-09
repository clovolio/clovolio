<script lang="ts">
  /** AI settings with the exact payload preview. Shown when the server has a key. */
  import Card from '../ui/Card.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { app } from '../stores/app.svelte.ts';
  import { errorText } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let settings = $state<{ enabled: boolean; includeNotes: boolean } | null>(null);
  let preview = $state<string | null>(null);
  let error = $state<string | null>(null);
  const month = $derived(app.summary?.latestMonth ?? null);

  void unwrap(api.GET('/api/v1/ai/settings'))
    .then((s) => (settings = s))
    .catch((e) => (error = errorText(e)));
  async function loadPreview() {
    if (!month) return;
    try {
      const p = await unwrap(api.GET('/api/v1/ai/preview', { params: { query: { month } } }));
      preview = JSON.stringify(p.payload, null, 2);
    } catch (e) {
      error = errorText(e);
    }
  }
  $effect(() => {
    void month;
    void settings?.includeNotes;
    void loadPreview();
  });

  async function set(key: 'enabled' | 'includeNotes', on: boolean) {
    if (!settings) return;
    error = null;
    try {
      settings = await unwrap(api.PUT('/api/v1/ai/settings', { body: { ...settings, [key]: on } }));
    } catch (e) {
      error = errorText(e);
    }
  }
</script>

<Card class="ai-card">
  <h2>{m.ai_title()}</h2>
  <p class="help">{m.ai_sub()}</p>
  {#if settings}
    {#each [['enabled', m.ai_enable], ['includeNotes', m.ai_include_notes]] as const as [key, label] (key)}
      <label class="toggle">
        <input
          type="checkbox"
          checked={settings[key]}
          onchange={(e) => set(key, e.currentTarget.checked)}
        />
        <span>{label()}</span>
      </label>
    {/each}
  {/if}
  {#if month && preview}
    <details>
      <summary>{m.ai_preview({ month: fmt.month(month) })}</summary>
      <pre>{preview}</pre>
    </details>
  {:else}
    <p class="help">{m.ai_preview_none()}</p>
  {/if}
  <InlineError message={error} />
</Card>

<style>
  :global(.ai-card) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  .help {
    margin: 0;
  }
  .toggle {
    display: flex;
    gap: 12px;
    align-items: center;
    min-height: 44px;
    cursor: pointer;
  }
  .toggle input {
    width: 20px;
    height: 20px;
    flex: none;
    margin: 0;
  }
  details {
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }
  summary {
    cursor: pointer;
    padding: 10px 12px;
    background: var(--surface-2);
    font-size: 13px;
    font-weight: 700;
    min-height: 44px;
    display: flex;
    align-items: center;
  }
  pre {
    margin: 0;
    padding: 12px;
    font-size: 12px;
    line-height: 1.5;
    overflow: auto;
    max-height: 280px;
    background: var(--surface);
  }
</style>
