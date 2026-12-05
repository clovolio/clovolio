<script lang="ts">
  import Button from '../ui/Button.svelte';
  import TextField from '../ui/TextField.svelte';
  import SelectField from '../ui/SelectField.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { app } from '../stores/app.svelte.ts';
  import {
    PLATFORM_KINDS,
    errorText,
    kindLabel,
    sourceLabel,
    type PlatformKind,
  } from '../labels.ts';
  import { m } from '../i18n.ts';

  let { label = m.new_platform(), onadded }: { label?: string; onadded: (id: string) => void } =
    $props();
  let name = $state('');
  let kind = $state<PlatformKind>('bank');
  let source = $state('manual');
  let error = $state<string | null>(null);
  let busy = $state(false);
  const sources = $derived(app.config?.platformSources ?? [{ id: 'manual', label: 'Manual' }]);

  async function add() {
    error = null;
    if (!name.trim()) {
      error = m.err_required();
      return;
    }
    busy = true;
    try {
      const r = await unwrap(api.POST('/api/v1/platforms', { body: { name, kind, source } }));
      name = '';
      onadded(r.id);
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="addp">
  <div class="f2"><TextField {label} placeholder={m.new_platform_ph()} bind:value={name} /></div>
  <div class="f1">
    <SelectField
      label={m.platform_type()}
      bind:value={kind}
      options={PLATFORM_KINDS.map((k) => ({ value: k, label: kindLabel(k) }))}
    />
  </div>
  {#if sources.length > 1}
    <div class="f1">
      <SelectField
        label={m.how_it_updates()}
        bind:value={source}
        options={sources.map((s) => ({ value: s.id, label: sourceLabel(s.id, s.label) }))}
      />
    </div>
  {/if}
  <Button variant="ghost" onclick={add} loading={busy}>{m.add_platform()}</Button>
  <p class="help full">{m.add_platform_help()}</p>
  <div class="full"><InlineError message={error} /></div>
</div>

<style>
  .addp {
    background: var(--surface);
    border: 1px dashed var(--border-strong);
    border-radius: var(--r-card);
    padding: 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-end;
  }
  .f2 {
    flex: 2 1 200px;
  }
  .f1 {
    flex: 1 1 150px;
  }
  .full {
    flex: 1 1 100%;
  }
  p {
    margin: 0;
  }
</style>
