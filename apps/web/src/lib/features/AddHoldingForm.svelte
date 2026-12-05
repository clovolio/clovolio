<script lang="ts">
  import { ASSET_CLASSES, UNITS, suggestClass, type AssetClass } from '@clovolio/core';
  import Button from '../ui/Button.svelte';
  import TextField from '../ui/TextField.svelte';
  import SelectField from '../ui/SelectField.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import { untrack } from 'svelte';
  import { api, unwrap } from '../api/client.ts';
  import type { UnitCode } from '../api/types.ts';
  import { classLabel, errorText } from '../labels.ts';
  import { m } from '../i18n.ts';

  let {
    platformId,
    baseCurrency,
    onadded,
    oncancel,
  }: {
    platformId: string;
    baseCurrency: string;
    onadded: (id: string) => void;
    oncancel: () => void;
  } = $props();

  let name = $state('');
  let unit = $state(untrack(() => baseCurrency));
  let cls = $state<AssetClass>('cash');
  let tag = $state('');
  let error = $state<string | null>(null);
  let busy = $state(false);

  const hint = $derived(
    cls === 'cash'
      ? m.hint_cash()
      : cls === 'stocks' && unit === 'USD'
        ? m.hint_usd_stocks()
        : m.hint_class({ cls: classLabel(cls) }),
  );

  async function add() {
    error = null;
    if (!name.trim()) {
      error = m.err_required();
      return;
    }
    busy = true;
    try {
      const r = await unwrap(
        api.POST('/api/v1/platforms/{id}/holdings', {
          params: { path: { id: platformId } },
          body: { name, unit: unit as UnitCode, assetClass: cls, tag: tag.trim() || null },
        }),
      );
      onadded(r.id);
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<div class="addh">
  <div class="f2">
    <TextField label={m.holding_name()} placeholder={m.holding_name_ph()} bind:value={name} />
  </div>
  <div class="f1">
    <SelectField
      label={m.recorded_in()}
      bind:value={unit}
      onchange={(u) => (cls = suggestClass(u, cls))}
      options={Object.keys(UNITS).map((u) => ({ value: u, label: u }))}
    />
  </div>
  <div class="f1">
    <SelectField
      label={m.asset_class()}
      bind:value={cls}
      options={ASSET_CLASSES.map((c) => ({ value: c, label: classLabel(c) }))}
    />
  </div>
  <div class="f1">
    <TextField label={m.tag_label()} placeholder={m.tag_ph()} bind:value={tag} />
  </div>
  <div class="btns">
    <Button onclick={add} loading={busy}>{m.add()}</Button>
    <Button variant="ghost" onclick={oncancel}>{m.cancel()}</Button>
  </div>
  <p class="help full">{hint}</p>
  <div class="full"><InlineError message={error} /></div>
</div>

<style>
  .addh {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: flex-end;
    padding: 14px 0 4px;
  }
  .f2 {
    flex: 2 1 200px;
  }
  .f1 {
    flex: 1 1 150px;
  }
  .btns {
    display: flex;
    gap: 10px;
  }
  .full {
    flex: 1 1 100%;
  }
  p {
    margin: 0;
  }
</style>
