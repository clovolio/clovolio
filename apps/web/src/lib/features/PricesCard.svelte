<script lang="ts">
  import { basePerUnit, roundTo } from '@clovolio/core';
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import Note from '../ui/Note.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import ProgressBar from '../ui/ProgressBar.svelte';
  import CoinGeckoCredit from '../ui/CoinGeckoCredit.svelte';
  import { api, unwrap } from '../api/client.ts';
  import type { UnitCode } from '../api/types.ts';
  import { ageText, errorText, rateSourceLabel } from '../labels.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';

  let msg = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let editing = $state<string | null>(null);
  let editValue = $state('');

  const p = $derived(app.prices);
  const base = $derived(p?.baseCurrency ?? 'IDR');
  // Rows: units in use (USD shown as the anchor of the base), then anything else cached.
  const rows = $derived.by(() => {
    if (!p) return [];
    const baseRow = p.rates.find((r) => r.unit === base);
    const out: {
      unit: string;
      value: string | null;
      source: string | null;
      age: number | null;
      manual: boolean;
    }[] = [];
    if (base !== 'USD') {
      out.push({
        unit: 'USD',
        value: baseRow ? fmt.full(roundTo(basePerUnit('1', baseRow.usdPerUnit), 2), base) : null,
        source: baseRow?.source ?? null,
        age: baseRow?.ageMinutes ?? null,
        manual: !!baseRow?.manual,
      });
    }
    for (const u of p.units.filter((x) => x !== base)) {
      const r = p.rates.find((x) => x.unit === u);
      out.push({
        unit: u,
        value: r?.basePerUnit ? fmt.full(roundTo(r.basePerUnit, 4), base) : null,
        source: r?.source ?? null,
        age: r?.ageMinutes ?? null,
        manual: !!r?.manual,
      });
    }
    return out;
  });

  async function refresh() {
    busy = true;
    msg = null;
    error = null;
    try {
      const r = await unwrap(api.POST('/api/v1/prices/refresh'));
      msg =
        r.crypto === 'refreshed' || r.fiat === 'refreshed'
          ? m.refresh_done()
          : r.crypto === 'disabled'
            ? m.refresh_disabled()
            : r.crypto === 'failed' || r.fiat === 'failed'
              ? m.refresh_failed()
              : m.refresh_too_soon();
      await Promise.all([app.refreshPrices(), app.refreshSummary()]);
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
  async function saveManual(unit: string) {
    const v = fmt.parse(editValue);
    if (!v || v === '0') {
      error = m.err_invalid_amount();
      return;
    }
    error = null;
    try {
      await unwrap(
        api.PUT('/api/v1/prices/{unit}/manual', {
          params: { path: { unit: unit as UnitCode } },
          body: { basePerUnit: v },
        }),
      );
      editing = null;
      await app.refreshPrices();
    } catch (e) {
      error = errorText(e);
    }
  }
  async function clearManual(unit: string) {
    const u = unit === 'USD' ? base : unit;
    try {
      await unwrap(
        api.DELETE('/api/v1/prices/{unit}/manual', { params: { path: { unit: u as UnitCode } } }),
      );
      await app.refreshPrices();
    } catch (e) {
      error = errorText(e);
    }
  }
</script>

<Card class="col-card" id="prices">
  <div class="head">
    <h2>{m.prices_title()}</h2>
    {#if app.isOwner}<Button variant="ghost" onclick={refresh} loading={busy}>
        {m.refresh_now()}
      </Button>{/if}
  </div>
  {#if msg}<Note tone="plain">{msg}</Note>{/if}
  <InlineError message={error} />
  {#if rows.length === 0}
    <p class="help">{m.no_rates_yet()}</p>
  {/if}
  <ul class="rates">
    {#each rows as r (r.unit)}
      <li>
        <strong class="code">{r.unit}</strong>
        <span class="num val">{r.value ? m.rate_row({ unit: r.unit, value: r.value }) : '—'}</span>
        <span class="src">
          {r.source ? `${rateSourceLabel(r.source)} · ${ageText(r.age ?? 0)}` : ''}
        </span>
        {#if app.isOwner}
          {#if editing === r.unit}
            <span class="edit">
              <MoneyInput id="manual-{r.unit}" unit={base} compact bind:value={editValue} />
              <Button onclick={() => saveManual(r.unit)}>{m.save()}</Button>
              <Button variant="ghost" onclick={() => (editing = null)}>{m.cancel()}</Button>
            </span>
          {:else}
            <span class="acts">
              <button
                type="button"
                class="lnk"
                aria-label={m.set_rate_for({ unit: r.unit })}
                onclick={() => {
                  editing = r.unit;
                  editValue = '';
                }}
              >
                {m.set_rate()}
              </button>
              {#if r.manual}<button type="button" class="lnk" onclick={() => clearManual(r.unit)}>
                  {m.use_feed()}
                </button>{/if}
            </span>
          {/if}
        {/if}
      </li>
    {/each}
  </ul>
  {#if p?.crypto.enabled}
    <div>
      <div class="usage">
        <span>{m.coingecko_calls()}</span><span class="num">
          {p.crypto.callsThisMonth} / {p.crypto.monthlyLimit}
        </span>
      </div>
      <ProgressBar
        pct={Math.min(100, Math.round((p.crypto.callsThisMonth / p.crypto.monthlyLimit) * 100))}
        tone="ink"
        label={m.coingecko_calls()}
      />
    </div>
  {/if}
  {#if p?.crypto.enabled}<CoinGeckoCredit />{/if}
  <p class="help">{m.fiat_credit()}</p>
</Card>

<style>
  .head {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
  }
  .rates {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px solid var(--line);
    font-size: 14px;
  }
  .code {
    flex: 0 0 56px;
  }
  .val {
    flex: 1 1 140px;
  }
  .src {
    font-size: 12px;
    color: var(--text-2);
  }
  .acts,
  .edit {
    display: flex;
    gap: 10px;
    align-items: center;
    margin-left: auto;
  }
  .edit {
    flex: 1 1 100%;
    flex-wrap: wrap;
  }
  .lnk {
    background: none;
    border: 0;
    color: var(--ink);
    text-decoration: underline;
    font-size: 13px;
    min-height: 44px;
    padding: 0 4px;
  }
  .usage {
    display: flex;
    justify-content: space-between;
    font-size: 13px;
    color: var(--text-2);
    margin-bottom: 6px;
  }
  p {
    margin: 0;
  }
</style>
