<script lang="ts">
  /**
   * Illiquid assets (house, car, business share…): owned, not spendable soon. Each value follows a
   * yearly rate between recorded values; once a year the owner confirms it or types a new one.
   * `checksOnly` shows just the assets due for that yearly check (on the check-in page).
   */
  import {
    ASSET_KINDS,
    DEFAULT_ASSET_RATES,
    type AssetKind,
    compareMonths,
    fiatUnits,
  } from '@clovolio/core';
  import Card from '../ui/Card.svelte';
  import Button from '../ui/Button.svelte';
  import MoneyInput from '../ui/MoneyInput.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import RowMenu from '../ui/RowMenu.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { Loader } from '../loader.svelte.ts';
  import { app } from '../stores/app.svelte.ts';
  import { assetKindLabel, errorText } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let { checksOnly = false }: { checksOnly?: boolean } = $props();

  const data = new Loader(() => unwrap(api.GET('/api/v1/assets')));
  type Asset = NonNullable<typeof data.data>['items'][number];

  const base = $derived(data.data?.baseCurrency ?? 'IDR');
  const month = $derived(data.data?.month ?? '');
  const held = $derived(data.data?.items.filter((a) => a.value !== null) ?? []);
  const sold = $derived(data.data?.items.filter((a) => a.soldMonth) ?? []);
  const due = $derived(held.filter((a) => a.checkDue));
  const shown = $derived(checksOnly ? due : held);

  let error = $state<string | null>(null);
  let editing = $state<{ id: string; mode: 'value' | 'rate' } | null>(null);
  let input = $state('');
  let busy = $state(false);

  const pct = (r: string) => fmt.pct(r, true);
  const parseRate = (s: string) => {
    const v = s.trim().replace(',', '.').replace('−', '-').replace('+', '');
    return /^-?\d+(\.\d+)?$/.test(v) ? v : null;
  };

  async function act(fn: () => Promise<unknown>) {
    error = null;
    busy = true;
    try {
      await fn();
      editing = null;
      input = '';
      await data.load();
      await app.refreshSummary();
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
  const putValue = (a: Asset, value: string, source: 'check' | 'typed') =>
    act(() =>
      unwrap(
        api.PUT('/api/v1/assets/{id}/values/{month}', {
          params: { path: { id: a.id, month } },
          body: { value, source },
        }),
      ),
    );
  function saveTyped(a: Asset) {
    const v = fmt.parse(input);
    if (!v || v.startsWith('-') || v === '0') return (error = m.err_invalid_amount());
    void putValue(a, v, 'typed');
  }
  function saveRate(a: Asset) {
    const r = parseRate(input);
    if (r === null) return (error = m.err_invalid_rate());
    void act(() =>
      unwrap(
        api.PATCH('/api/v1/assets/{id}', {
          params: { path: { id: a.id } },
          body: { version: a.version, ratePct: r },
        }),
      ),
    );
  }
  const setSold = (a: Asset, soldMonth: string | null) =>
    act(() =>
      unwrap(
        api.PATCH('/api/v1/assets/{id}', {
          params: { path: { id: a.id } },
          body: { version: a.version, soldMonth },
        }),
      ),
    );
  const remove = (a: Asset) =>
    act(() => unwrap(api.DELETE('/api/v1/assets/{id}', { params: { path: { id: a.id } } })));

  // Add form.
  let adding = $state(false);
  let name = $state('');
  let kind = $state<AssetKind>('property');
  let rate = $state(DEFAULT_ASSET_RATES.property);
  let value = $state('');
  let currency = $state<string | undefined>(undefined);
  const nowYear = new Date().getFullYear();
  let year = $state(String(nowYear));
  let mon = $state(String(new Date().getMonth() + 1).padStart(2, '0'));
  const years = Array.from({ length: 41 }, (_, i) => String(nowYear - i));
  function pickKind(k: AssetKind) {
    kind = k;
    rate = DEFAULT_ASSET_RATES[k];
  }
  function add(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    const v = fmt.parse(value);
    const r = parseRate(rate);
    const acquiredMonth = `${year}-${mon}`;
    if (!name.trim()) return (error = m.err_required());
    if (!v || v.startsWith('-') || v === '0') return (error = m.err_invalid_amount());
    if (r === null) return (error = m.err_invalid_rate());
    if (month && compareMonths(acquiredMonth, month) > 0)
      return (error = m.err_future_month_event());
    void act(async () => {
      await unwrap(
        api.POST('/api/v1/assets', {
          body: {
            name,
            kind,
            currency: (currency || base) as 'IDR',
            ratePct: r,
            acquiredMonth,
            value: v,
          },
        }),
      );
      adding = false;
      name = '';
      value = '';
    });
  }
</script>

{#if !checksOnly || due.length}
  <section class="assets" aria-labelledby={checksOnly ? 'assets-check-h' : 'assets-h'}>
    {#if checksOnly}
      <h2 id="assets-check-h" class="sec">{m.asset_checks_title()}</h2>
      <p class="sub">{m.asset_checks_sub()}</p>
    {:else}
      <div class="head">
        <h2 id="assets-h" class="sec">{m.assets_title()}</h2>
        {#if data.data && held.length}
          <span class="num tot">{fmt.money(data.data.totalBase, base)}</span>
        {/if}
      </div>
      <p class="sub">{m.assets_sub()}</p>
    {/if}

    {#if shown.length}
      <Card class="list">
        {#each shown as a (a.id)}
          <div class="row">
            <div class="main">
              <span class="name">{a.name}</span>
              <span class="meta">
                {assetKindLabel(a.kind)} · {m.asset_rate_line({
                  rate: pct(a.ratePct),
                  month: fmt.month(a.acquiredMonth),
                })}
              </span>
            </div>
            <span class="num val">
              {fmt.money(a.valueBase ?? a.value ?? '0', a.valueBase ? base : a.currency)}
            </span>
            {#if !checksOnly}
              <RowMenu label={m.actions_for({ name: a.name })}>
                <button
                  type="button"
                  onclick={() => ((editing = { id: a.id, mode: 'value' }), (input = ''))}
                >
                  {m.asset_update_value()}
                </button>
                <button
                  type="button"
                  onclick={() => ((editing = { id: a.id, mode: 'rate' }), (input = a.ratePct))}
                >
                  {m.asset_change_rate()}
                </button>
                <button type="button" onclick={() => setSold(a, month)}>
                  {m.asset_mark_sold()}
                </button>
                <button type="button" class="danger" onclick={() => remove(a)}>
                  {m.asset_delete()}
                </button>
              </RowMenu>
            {/if}
          </div>
          {#if a.checkDue}
            <div class="check">
              <span>{m.asset_check_q({ value: fmt.money(a.value ?? '0', a.currency) })}</span>
              <Button variant="ghost" loading={busy} onclick={() => putValue(a, a.value!, 'check')}>
                {m.asset_check_keep()}
              </Button>
              <button
                type="button"
                class="xlink"
                onclick={() => ((editing = { id: a.id, mode: 'value' }), (input = ''))}
              >
                {m.asset_check_new()}
              </button>
            </div>
          {/if}
          {#if editing?.id === a.id}
            <form
              class="edit"
              novalidate
              onsubmit={(e) => {
                e.preventDefault();
                if (editing?.mode === 'rate') saveRate(a);
                else saveTyped(a);
              }}
            >
              {#if editing.mode === 'rate'}
                <label for="rate-{a.id}">{m.asset_rate()}</label>
                <input id="rate-{a.id}" class="inp" inputmode="decimal" bind:value={input} />
              {:else}
                <label for="val-{a.id}">
                  {m.asset_value_now({ month: fmt.month(month, true) })}
                </label>
                <MoneyInput id="val-{a.id}" unit={a.currency} bind:value={input} compact />
              {/if}
              <Button type="submit" loading={busy}>{m.asset_save()}</Button>
              <Button variant="ghost" onclick={() => (editing = null)}>{m.cancel()}</Button>
            </form>
          {/if}
        {/each}
      </Card>
    {/if}
    <InlineError message={error} />

    {#if !checksOnly}
      {#if sold.length}
        <p class="meta">
          {#each sold as a, i (a.id)}{i ? ' · ' : ''}{a.name}: {m.asset_sold_line({
              month: fmt.month(a.soldMonth!),
            })}
            <button type="button" class="xlink" onclick={() => setSold(a, null)}>
              {m.asset_unsell()}
            </button>{/each}
        </p>
      {/if}
      {#if adding}
        <Card>
          <form class="addf" onsubmit={add} novalidate>
            <span class="lbl">{m.asset_add_title()}</span>
            <label for="as-name">{m.asset_name()}</label>
            <input id="as-name" class="inp" bind:value={name} placeholder={m.asset_name_ph()} />
            <label for="as-kind">{m.asset_kind()}</label>
            <select
              id="as-kind"
              class="inp"
              value={kind}
              onchange={(e) => pickKind((e.currentTarget as HTMLSelectElement).value as AssetKind)}
            >
              {#each ASSET_KINDS as k (k)}<option value={k}>{assetKindLabel(k)}</option>{/each}
            </select>
            <span class="lbl2">{m.asset_bought()}</span>
            <div class="pair">
              <label class="sr-only" for="as-mon">{m.life_month()}</label>
              <select id="as-mon" class="inp" bind:value={mon}>
                {#each Array.from( { length: 12 }, (_, i) => String(i + 1).padStart(2, '0') ) as mm (mm)}
                  <option value={mm}>{fmt.month(`2000-${mm}`, true).split(' ')[0]}</option>
                {/each}
              </select>
              <label class="sr-only" for="as-year">{m.life_year()}</label>
              <select id="as-year" class="inp" bind:value={year}>
                {#each years as y (y)}<option value={y}>{y}</option>{/each}
              </select>
            </div>
            <label for="as-value">{m.asset_value()}</label>
            <MoneyInput
              id="as-value"
              currencyLabel={m.currency_label()}
              bind:value
              bind:currency
              currencies={[base, ...fiatUnits().filter((c) => c !== base)]}
              compact
            />
            <label for="as-rate">{m.asset_rate()}</label>
            <input
              id="as-rate"
              class="inp"
              inputmode="decimal"
              bind:value={rate}
              aria-describedby="as-rate-help"
            />
            <p class="help" id="as-rate-help">{m.asset_rate_help()}</p>
            <div class="btns">
              <Button type="submit" loading={busy}>{m.asset_add()}</Button>
              <Button variant="ghost" onclick={() => (adding = false)}>{m.cancel()}</Button>
            </div>
          </form>
        </Card>
      {:else}
        <button type="button" class="xlink" onclick={() => (adding = true)}>
          {m.asset_add_link()}
        </button>
      {/if}
    {/if}
  </section>
{/if}

<style>
  .assets {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .head {
    display: flex;
    align-items: baseline;
    justify-content: space-between;
    gap: 12px;
  }
  .sec {
    font-size: 18px;
    margin: 0;
  }
  .tot {
    font-weight: 700;
  }
  .sub,
  .meta,
  .help {
    color: var(--text-3);
    font-size: 14px;
    margin: 0;
  }
  .row {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 16px;
    border-top: 1px solid var(--line);
  }
  .row:first-child {
    border-top: 0;
  }
  .main {
    display: flex;
    flex-direction: column;
    flex: 1;
    min-width: 0;
  }
  .name {
    font-weight: 700;
  }
  .val {
    font-weight: 700;
    white-space: nowrap;
  }
  .check,
  .edit {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 0 16px 12px;
  }
  .check span {
    flex: 1 1 200px;
  }
  .edit label {
    flex-basis: 100%;
    font-size: 14px;
    color: var(--text-2);
  }
  .addf {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .addf label,
  .lbl2 {
    font-size: 14px;
    color: var(--text-2);
    margin-top: 6px;
  }
  .lbl {
    font-weight: 700;
  }
  .pair {
    display: flex;
    gap: 8px;
  }
  .pair .inp {
    flex: 1;
  }
  .btns {
    display: flex;
    gap: 8px;
    margin-top: 8px;
  }
  .inp {
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  .xlink {
    align-self: flex-start;
    background: none;
    border: 0;
    padding: 4px 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 14px;
    min-height: 44px;
  }
  .danger {
    color: var(--bad-fg);
  }
</style>
