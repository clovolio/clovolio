<script lang="ts">
  import {
    ASSET_CLASSES,
    type AssetClass,
    MissingRateError,
    buyBar,
    convert,
  } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import Note from '../lib/ui/Note.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import SelectField from '../lib/ui/SelectField.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import BuyReadiness from '../lib/features/BuyReadiness.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { paths } from '../lib/api/schema.d.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { classLabel, errorText } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';

  type Check = Awaited<ReturnType<typeof runCheck>>;
  type Unit =
    paths['/api/v1/buys/check']['post']['requestBody']['content']['application/json']['unit'];

  const data = new Loader(async () => {
    const [platforms, buys, goals] = await Promise.all([
      unwrap(api.GET('/api/v1/platforms')),
      unwrap(api.GET('/api/v1/buys')),
      unwrap(api.GET('/api/v1/goals')),
      app.refreshSummary(),
    ]);
    return { platforms: platforms.items, buys: buys.items, goals: goals.items };
  });

  const base = $derived(app.summary?.baseCurrency ?? app.me?.household.baseCurrency ?? 'IDR');
  const currencies = $derived([
    ...new Set([...(app.summary?.inCurrencies ?? []).map((c) => c.code), base, 'USD']),
  ]);
  // Classes that hold money right now, cash first.
  const sources = $derived.by(() => {
    const held = (data.data?.platforms ?? []).flatMap((p) =>
      p.holdings.filter((h) => h.status === 'open').map((h) => h.assetClass as AssetClass),
    );
    return ASSET_CLASSES.filter((c) => held.includes(c)).map((c) => ({
      value: `class:${c}`,
      label: classLabel(c),
    }));
  });

  // The check needs holdings and a saved check-in; a floor is what it protects.
  const hasFloor = $derived((data.data?.goals ?? []).some((g) => g.kind === 'floor'));
  const ready = $derived(sources.length > 0 && !!app.summary?.latestMonth);

  let what = $state('');
  let from = $state('');
  let amount = $state('');
  let unit = $state('');
  let check = $state<Check | null>(null);
  let checkError = $state<string | null>(null);
  let actionError = $state<string | null>(null);
  let done = $state<string | null>(null);
  let busy = $state(false);

  $effect(() => {
    if (!from && sources.length) from = sources[0]!.value;
  });
  $effect(() => {
    if (!unit) unit = base;
  });

  const parsed = $derived(fmt.parse(amount));
  // "≈ $606" next to the available amount, at the latest check-in's rates.
  const approx = $derived.by(() => {
    if (!valid || unit === 'USD' || !app.summary?.rates) return null;
    try {
      return fmt.money(convert(parsed!, unit, 'USD', app.summary.rates), 'USD');
    } catch (e) {
      if (e instanceof MissingRateError) return null;
      throw e;
    }
  });
  const valid = $derived(parsed !== null && parsed !== '0' && !parsed.startsWith('-'));
  const sourceName = $derived(sources.find((s) => s.value === from)?.label ?? '');

  function runCheck(a: string) {
    return unwrap(
      api.POST('/api/v1/buys/check', { body: { amount: a, unit: unit as Unit, paysFrom: from } }),
    );
  }

  // Re-check shortly after the inputs settle.
  let seq = 0;
  $effect(() => {
    const a = valid ? parsed! : null;
    const deps = [from, unit];
    void deps;
    done = null;
    if (!a || !from) {
      check = null;
      checkError = null;
      return;
    }
    const mine = ++seq;
    const t = setTimeout(async () => {
      try {
        const res = await runCheck(a);
        if (mine === seq) {
          check = res;
          checkError = null;
        }
      } catch (e) {
        if (mine === seq) {
          check = null;
          checkError = errorText(e);
        }
      }
    }, 250);
    return () => clearTimeout(t);
  });

  const broken = $derived(check?.affected.find((a) => a.breaks) ?? null);
  const floor = $derived(check?.affected[0] ?? null);

  async function log(cooling: boolean) {
    if (!valid) return;
    busy = true;
    actionError = null;
    try {
      await unwrap(
        api.POST('/api/v1/buys', {
          body: {
            what: what.trim() || sourceName,
            amount: parsed!,
            unit: unit as Unit,
            paysFrom: from,
            cooling,
          },
        }),
      );
      done = cooling ? m.buy_cooling_started() : m.buy_logged();
      amount = '';
      what = '';
      await data.load();
    } catch (e) {
      actionError = errorText(e);
    } finally {
      busy = false;
    }
  }

  async function settle(id: string, version: number, status: 'bought' | 'cancelled') {
    actionError = null;
    try {
      await unwrap(
        api.PATCH('/api/v1/buys/{id}', { params: { path: { id } }, body: { version, status } }),
      );
      await data.load();
    } catch (e) {
      actionError = errorText(e);
    }
  }

  type Buy = NonNullable<typeof data.data>['buys'][number];
  function subLine(b: Buy) {
    if (b.status === 'cooling')
      return b.coolingEnded
        ? m.buy_sub_cooling_ended()
        : m.buy_sub_cooling({ date: fmt.dateTime(b.coolingUntil ?? b.createdAt) });
    if (b.status === 'bought') return m.buy_sub_bought();
    if (b.status === 'cancelled') return m.buy_sub_cancelled();
    return m.buy_sub_logged({ date: fmt.date(b.createdAt) });
  }
</script>

<svelte:head><title>{m.nav_buy()} · Clovolio</title></svelte:head>

<section class="page narrow">
  <div>
    <h1>{m.nav_buy()}</h1>
    <p class="sub">{m.buy_sub()}</p>
  </div>

  {#if data.error}
    <PageError message={data.error} onretry={() => data.load()} />
  {:else if !data.data}
    <Skeleton h={220} r={12} />
  {:else if !ready}
    <BuyReadiness
      hasAccounts={sources.length > 0}
      latestMonth={app.summary?.latestMonth ?? null}
      currentMonth={app.summary?.currentMonth ?? ''}
      {hasFloor}
    />
  {:else}
    {#if !hasFloor}
      <Note>
        {m.buy_no_floor()}
        <a href="/goals/new">{m.buy_no_floor_cta()}</a>
      </Note>
    {/if}
    <Card class="form-card">
      <TextField label={m.buy_what()} bind:value={what} />
      <SelectField label={m.buy_from()} bind:value={from} options={sources} />
      <div class="fld full">
        <label for="buy-amt">{m.buy_amount()}</label>
        <MoneyInput
          id="buy-amt"
          bind:value={amount}
          bind:currency={unit}
          {currencies}
          currencyLabel={m.buy_currency()}
          describedby="buy-help"
        />
        <span id="buy-help" class="help num">
          {check?.available
            ? m.buy_available({ source: sourceName, amount: fmt.money(check.available, unit) }) +
              (approx ? ` · ${m.buy_approx({ amount: approx })}` : '')
            : ''}
        </span>
      </div>
      <div class="result full">
        <div
          class="verdict"
          class:bad={!!broken}
          class:ok={check?.hasData && !broken}
          aria-live="polite"
        >
          {#if checkError}
            <InlineError message={checkError} />
          {:else if !valid}
            <span class="hint">{m.buy_enter_amount_hint()}</span>
          {:else if check && !check.hasData}
            <strong>{m.buy_no_data()}</strong>
          {:else if broken}
            <strong>{m.buy_breaks({ name: broken.name })}</strong>
            <span class="num">
              {m.buy_breaks_detail({
                source: sourceName,
                after: fmt.money(broken.after, broken.unit),
                short: fmt.money(broken.shortBy ?? '0', broken.unit),
                surplus: fmt.money(broken.surplus, broken.unit),
              })}
            </span>
          {:else if check && floor}
            <strong>{m.buy_safe()}</strong>
            <span class="num">
              {m.buy_safe_detail({
                after: fmt.money(floor.after, floor.unit),
                floor: fmt.money(floor.floor, floor.unit),
              })}
            </span>
          {:else if check?.available}
            <strong>{m.buy_safe()}</strong>
            <span class="num">
              {m.buy_safe_no_floor({
                after: fmt.money(check.available, unit),
              })}
            </span>
          {/if}
          {#if valid && check?.hasData && check.affected.length}
            <div class="fbars">
              {#each check.affected as a (a.goalId)}
                {@const b = buyBar(a.have, a.floor, a.after)}
                <div class="fbar">
                  <span class="fname">{a.name}</span>
                  <div class="track" aria-hidden="true">
                    <div class="after" class:bad={a.breaks} style:width="{b.afterPct}%"></div>
                    <span class="mark" style:left="{b.floorPct}%"></span>
                  </div>
                  <span class="num fline">
                    {m.buy_bar_line({
                      have: fmt.money(a.have, a.unit),
                      after: fmt.money(a.after, a.unit),
                      floor: fmt.money(a.floor, a.unit),
                    })}
                  </span>
                </div>
              {/each}
            </div>
          {/if}
        </div>

        {#if broken}
          <p class="memory">
            <strong>{m.buy_remember()}</strong>
            {check?.lesson
              ? m.buy_lesson({ month: fmt.month(check.lesson.month), text: check.lesson.text })
              : m.buy_lesson_default()}
          </p>
        {/if}

        <InlineError message={actionError} />
        {#if done}<Note>{done}</Note>{/if}
        {#if valid && check?.hasData}
          <div class="acts">
            {#if broken}
              <Button loading={busy} onclick={() => log(true)}>{m.buy_start_cooling()}</Button>
              {#if broken.unit === unit && broken.surplus !== '0' && !broken.surplus.startsWith('-')}
                <Button variant="ghost" onclick={() => (amount = fmt.input(broken.surplus, unit))}>
                  {m.buy_use_surplus({ amount: fmt.money(broken.surplus, unit) })}
                </Button>
              {/if}
            {:else}
              <Button loading={busy} onclick={() => log(false)}>{m.buy_log()}</Button>
            {/if}
          </div>
        {/if}
      </div>
    </Card>

    {#if data.data.buys.length}<h2>{m.buy_recent()}</h2>{/if}
    {#each data.data.buys as b (b.id)}
      <Card class="buy-row">
        <div class="grow">
          <strong>{m.buy_row({ what: b.what, amount: fmt.money(b.amount, b.unit) })}</strong>
          <span class="meta">{subLine(b)}</span>
        </div>
        {#if b.status === 'cooling'}
          <Button disabled={!b.coolingEnded} onclick={() => settle(b.id, b.version, 'bought')}>
            {m.buy_still_want()}
          </Button>
          <Button variant="ghost" onclick={() => settle(b.id, b.version, 'cancelled')}>
            {m.buy_cancel()}
          </Button>
        {/if}
      </Card>
    {/each}
  {/if}
</section>

<style>
  .narrow {
    max-width: 720px;
  }
  .page :global(.form-card) {
    padding: 18px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
    gap: 14px;
  }
  .full {
    grid-column: 1 / -1;
  }
  .result {
    display: flex;
    flex-direction: column;
    gap: 12px;
    border-top: 1px solid var(--line);
    padding-top: 14px;
  }
  .hint {
    font-size: 14px;
    color: var(--text-3);
  }
  .fbars {
    display: flex;
    flex-direction: column;
    gap: 10px;
    margin-top: 4px;
  }
  .fbar {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .fname {
    font-size: 13px;
    font-weight: 700;
  }
  .track {
    position: relative;
    height: 8px;
    border-radius: 4px;
    background: var(--line);
  }
  .after {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 4px;
    background: var(--gold);
  }
  .after.bad {
    background: var(--bad);
  }
  .mark {
    position: absolute;
    top: -4px;
    bottom: -4px;
    width: 2px;
    margin-left: -1px;
    background: var(--ink);
  }
  .fline {
    font-size: 13px;
    color: var(--text-2);
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .fld label {
    font-weight: 600;
    font-size: 14px;
  }
  .verdict {
    border-radius: 12px;
    padding: 16px;
    background: var(--surface);
    border: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  .verdict:not(.ok):not(.bad) {
    border: 0;
    padding: 0;
    background: none;
  }
  .verdict strong {
    font-size: 17px;
  }
  .verdict span {
    font-size: 14px;
  }
  .verdict.ok {
    background: var(--warn-bg);
    border-color: var(--warn-border);
    color: var(--warn-fg);
  }
  .verdict.bad {
    background: var(--bad-bg);
    border: 2px solid var(--bad);
    color: var(--bad-ink);
  }
  .memory {
    margin: 0;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 12px 14px;
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  h2 {
    margin: 8px 0 0;
    font-size: 18px;
  }
  .page :global(.buy-row) {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 12px 14px;
  }
  .grow {
    flex: 1 1 260px;
  }
  .meta {
    display: block;
    font-size: 13px;
    color: var(--text-2);
  }
</style>
