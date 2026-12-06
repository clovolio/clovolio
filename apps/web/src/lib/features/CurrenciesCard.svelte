<script lang="ts">
  import { UNITS, fiatUnits } from '@clovolio/core';
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import Chip from '../ui/Chip.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import SelectField from '../ui/SelectField.svelte';
  import { api, unwrap } from '../api/client.ts';
  import type { FiatCode, Settings, UnitCode } from '../api/types.ts';
  import { currencyName, errorText } from '../labels.ts';
  import { app } from '../stores/app.svelte.ts';
  import { m } from '../i18n.ts';

  let { settings, onchanged }: { settings: Settings; onchanged: (s: Settings) => void } = $props();
  let error = $state<string | null>(null);
  let toAdd = $state('');
  const canEdit = $derived(app.isOwner);
  const addable = $derived(
    Object.keys(UNITS).filter(
      (c) => c !== settings.baseCurrency && !settings.displayCurrencies.includes(c),
    ),
  );

  async function setBase(code: string) {
    if (code === settings.baseCurrency) return;
    if (!confirm(m.base_change_confirm({ code }))) return;
    error = null;
    try {
      onchanged(
        await unwrap(
          api.PATCH('/api/v1/settings', {
            body: { version: settings.version, baseCurrency: code as FiatCode },
          }),
        ),
      );
      const me = await unwrap(api.GET('/api/v1/auth/me'));
      app.me = me;
      await Promise.all([app.refreshSummary(), app.refreshPrices()]);
    } catch (e) {
      error = errorText(e);
    }
  }
  async function setDisplay(codes: string[]) {
    error = null;
    try {
      const r = await unwrap(
        api.PUT('/api/v1/display-currencies', { body: { codes: codes as UnitCode[] } }),
      );
      onchanged({ ...settings, displayCurrencies: r.codes });
      await Promise.all([app.refreshSummary(), app.refreshPrices()]);
    } catch (e) {
      error = errorText(e);
    }
  }
</script>

<Card class="col-card">
  <h2>{m.currencies_title()}</h2>
  {#if canEdit}
    <SelectField
      label={m.base_currency_label()}
      value={settings.baseCurrency}
      onchange={setBase}
      options={fiatUnits().map((c) => ({ value: c, label: `${c} · ${currencyName(c)}` }))}
    />
  {:else}
    <p>{m.base_currency()}: <strong>{settings.baseCurrency}</strong></p>
  {/if}
  <div class="fld">
    <span class="lbl">{m.also_show()}</span>
    <div class="chips">
      {#each settings.displayCurrencies as c (c)}
        <Chip>
          <strong>{c}</strong>
          {currencyName(c)}
          {#if canEdit}
            <button
              type="button"
              class="x"
              aria-label={m.remove_currency({ code: c })}
              onclick={() => setDisplay(settings.displayCurrencies.filter((x) => x !== c))}
            >
              ×
            </button>
          {/if}
        </Chip>
      {/each}
    </div>
  </div>
  {#if canEdit && settings.displayCurrencies.length < 4}
    <div class="add">
      <label class="sr-only" for="cur-add">{m.currency_to_add()}</label>
      <select id="cur-add" class="inp" bind:value={toAdd}>
        <option value="" disabled>{m.currency_to_add()}</option>
        {#each addable as c (c)}<option value={c}>{c} · {currencyName(c)}</option>{/each}
      </select>
      <Button
        variant="ghost"
        disabled={!toAdd}
        onclick={() => {
          setDisplay([...settings.displayCurrencies, toAdd]);
          toAdd = '';
        }}
      >
        {m.add_currency()}
      </Button>
    </div>
  {/if}
  <p class="help">{m.currencies_help()}</p>
  <InlineError message={error} />
</Card>

<style>
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lbl {
    font-weight: 600;
    font-size: 14px;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  .x {
    border: 0;
    background: none;
    font-size: 18px;
    line-height: 1;
    color: var(--text-2);
    min-width: 32px;
    min-height: 32px;
    margin: -6px -8px -6px 0;
  }
  .add {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .inp {
    flex: 1 1 200px;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  p {
    margin: 0;
  }
</style>
