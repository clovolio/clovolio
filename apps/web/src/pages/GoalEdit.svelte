<script lang="ts">
  import { ASSET_CLASSES, convert, fiatUnits, sum, type AssetClass } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import { untrack } from 'svelte';
  import type { Goal, UnitCode } from '../lib/api/types.ts';
  import { api, unwrap } from '../lib/api/client.ts';
  import { navigate } from '../lib/router/router.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { classLabel, errorText } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';

  let { params }: { params: Record<string, string> } = $props();
  const id = $derived(params.id);
  const isNew = $derived(!params.id);

  type Measure = 'classes' | 'btc' | 'stable_usdt' | 'gold_oz';
  let goal = $state<Goal | null>(null);
  let loadError = $state<string | null>(null);
  let loading = $state(untrack(() => !!params.id));
  let name = $state('');
  let kind = $state<'floor' | 'target'>('floor');
  let measure = $state<Measure>('classes');
  let classes = $state<AssetClass[]>(['cash']);
  let currency = $state(app.me?.household.baseCurrency ?? 'IDR');
  let amount = $state('');
  let targetMonth = $state('');
  let reason = $state('');
  let history = $state<
    {
      id: string;
      month: string;
      field: string;
      oldValue: string | null;
      newValue: string | null;
      reason: string | null;
    }[]
  >([]);
  let error = $state<string | null>(null);
  let amountError = $state<string | null>(null);
  let nameError = $state<string | null>(null);
  let classesError = $state<string | null>(null);
  $effect(() => {
    if (classes.length) classesError = null;
  });
  $effect(() => {
    if (name) nameError = null;
  });
  // For a new goal: what the chosen classes hold now (latest check-in), in the goal currency.
  const nowNew = $derived.by(() => {
    const sm = app.summary;
    if (goal || measure !== 'classes' || !sm?.latestMonth || sm.masked) return null;
    const inBase = sum(
      sm.allocation.filter((a) => classes.includes(a.assetClass as AssetClass)).map((a) => a.value),
    );
    try {
      return fmt.money(convert(inBase, sm.baseCurrency, currency, sm.rates), currency);
    } catch {
      return null;
    }
  });
  let busy = $state(false);

  async function load() {
    loading = true;
    loadError = null;
    try {
      const list = await unwrap(api.GET('/api/v1/goals'));
      const g = list.items.find((x) => x.id === id);
      if (!g) throw new Error('not found');
      goal = g;
      name = g.name;
      kind = g.kind;
      measure = g.measure;
      classes = g.classes as AssetClass[];
      currency = g.measure === 'classes' ? g.currency : (app.me?.household.baseCurrency ?? 'IDR');
      amount = fmt.input(g.amount, g.currency);
      targetMonth = g.targetMonth ?? '';
      history = (
        await unwrap(api.GET('/api/v1/goals/{id}/history', { params: { path: { id: g.id } } }))
      ).items;
    } catch (e) {
      loadError = errorText(e);
    } finally {
      loading = false;
    }
  }
  if (untrack(() => !!params.id)) void load();

  const unit = $derived(
    measure === 'btc'
      ? 'BTC'
      : measure === 'stable_usdt'
        ? 'USDT'
        : measure === 'gold_oz'
          ? 'XAU'
          : currency,
  );
  const currencies = $derived([
    ...new Set([app.me?.household.baseCurrency ?? 'IDR', ...fiatUnits()]),
  ]);

  function toggleClass(c: AssetClass) {
    classes = classes.includes(c) ? classes.filter((x) => x !== c) : [...classes, c];
  }

  async function save(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    amountError = null;
    nameError = null;
    classesError = null;
    const parsed = fmt.parse(amount);
    if (parsed === null) amountError = m.err_amount_format();
    else if (parsed === '0' || parsed.startsWith('-')) amountError = m.err_invalid_amount();
    if (measure === 'classes' && classes.length === 0) classesError = m.err_classes_required();
    if (!name.trim()) nameError = m.err_required();
    if (nameError || classesError || amountError || parsed === null) {
      error = m.err_validation();
      document.getElementById(nameError ? 'goal-name' : amountError ? 'goal-amount' : '')?.focus();
      return;
    }
    const body = {
      name,
      kind,
      measure,
      classes: measure === 'classes' ? classes : [],
      currency: unit as UnitCode,
      amount: parsed,
      targetMonth: kind === 'target' && targetMonth ? targetMonth : null,
    };
    busy = true;
    try {
      if (isNew) await unwrap(api.POST('/api/v1/goals', { body }));
      else
        await unwrap(
          api.PATCH('/api/v1/goals/{id}', {
            params: { path: { id: id! } },
            body: { ...body, version: goal!.version, reason: reason.trim() || null },
          }),
        );
      navigate('/');
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }

  async function remove() {
    if (!goal || !confirm(m.delete_goal_confirm())) return;
    busy = true;
    try {
      await unwrap(
        api.DELETE('/api/v1/goals/{id}', {
          params: { path: { id: goal.id }, query: { version: goal.version } },
        }),
      );
      navigate('/');
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head>
  <title>{isNew ? m.goal_new_title() : m.goal_edit_title()} · Clovolio</title>
</svelte:head>

<section class="page narrow">
  <h1>{isNew ? m.goal_new_title() : m.goal_edit_title()}</h1>
  {#if loadError}
    <PageError message={loadError} onretry={load} />
  {:else if loading}
    <Skeleton h={360} r={12} />
  {:else}
    <form onsubmit={save} novalidate>
      <Card class="form-card">
        <TextField
          id="goal-name"
          label={m.goal_name()}
          placeholder={m.goal_name_ph()}
          bind:value={name}
          error={nameError}
          required
        />

        <fieldset>
          <legend>{m.tracks()}</legend>
          <div class="opts">
            {#each [['classes', m.tracks_classes()], ['btc', m.measure_btc()], ['stable_usdt', m.measure_stable()], ['gold_oz', m.measure_gold()]] as [v, label] (v)}
              <label class="radio-row">
                <input type="radio" name="measure" value={v} bind:group={measure} />
                {label}
              </label>
            {/each}
          </div>
          {#if measure === 'classes'}
            <p class="help">{m.pick_classes()}</p>
            <div class="chips">
              {#each ASSET_CLASSES as c (c)}
                <button
                  type="button"
                  class="pick"
                  aria-pressed={classes.includes(c)}
                  onclick={() => toggleClass(c)}
                >
                  {classLabel(c)}
                </button>
              {/each}
            </div>
            {#if classesError}<p class="err" role="alert">{classesError}</p>{/if}
          {/if}
        </fieldset>

        <fieldset>
          <legend>{m.goal_type()}</legend>
          <div class="kinds">
            <label class="kind" class:on={kind === 'floor'}>
              <input type="radio" name="kind" value="floor" bind:group={kind} />
              <span>
                <strong>{m.goal_floor()}</strong><span class="d">{m.floor_detail()}</span>
              </span>
            </label>
            <label class="kind" class:on={kind === 'target'}>
              <input type="radio" name="kind" value="target" bind:group={kind} />
              <span>
                <strong>{m.goal_target()}</strong><span class="d">{m.target_detail()}</span>
              </span>
            </label>
          </div>
        </fieldset>

        <div class="fld">
          <label for="goal-amount">{m.amount()}</label>
          {#if measure === 'classes'}
            <MoneyInput
              id="goal-amount"
              bind:value={amount}
              bind:currency
              {currencies}
              currencyLabel={m.goal_currency()}
              invalid={!!amountError}
              describedby="goal-amount-help"
            />
          {:else}
            <MoneyInput
              id="goal-amount"
              bind:value={amount}
              {unit}
              invalid={!!amountError}
              describedby="goal-amount-help"
            />
          {/if}
          {#if amountError}<p class="err" role="alert" id="goal-amount-help">{amountError}</p>
          {:else if goal && goal.evaluation.status !== 'no_data' && goal.measure === measure}<p
              class="help num"
              id="goal-amount-help"
            >
              {m.now_value({ amount: fmt.full(goal.evaluation.current, goal.evaluation.unit) })}
            </p>
          {:else if nowNew}<p class="help num" id="goal-amount-help">
              {m.now_value({ amount: nowNew })}
            </p>{/if}
        </div>

        {#if kind === 'target'}
          <div class="fld">
            <label for="goal-target-month">{m.target_date()}</label>
            <input
              id="goal-target-month"
              class="inp"
              type="month"
              bind:value={targetMonth}
              min={app.summary?.currentMonth}
              aria-describedby="goal-target-help"
            />
            <p class="help" id="goal-target-help">{m.target_date_help()}</p>
          </div>
        {/if}
        {#if goal}
          <div class="fld">
            <label for="goal-reason">{m.change_reason()}</label>
            <input
              id="goal-reason"
              class="inp"
              bind:value={reason}
              maxlength="500"
              placeholder={m.change_reason_ph()}
            />
          </div>
        {/if}
        {#if history.length}
          <div class="fld">
            <span class="hl">{m.history_title()}</span>
            <ul class="history">
              {#each history as h (h.id)}
                <li>
                  {#if h.field === 'amount'}{m.history_amount({
                      month: fmt.month(h.month),
                      from: h.oldValue ? fmt.money(h.oldValue, goal!.evaluation.unit) : m.none(),
                      to: h.newValue ? fmt.money(h.newValue, goal!.evaluation.unit) : m.none(),
                    })}
                  {:else if h.field === 'target_month'}{m.history_date({
                      month: fmt.month(h.month),
                      from: h.oldValue ? fmt.month(h.oldValue) : m.none(),
                      to: h.newValue ? fmt.month(h.newValue) : m.none(),
                    })}
                  {:else}{m.history_classes({ month: fmt.month(h.month) })}{/if}
                  {#if h.reason}<span class="why">“{h.reason}”</span>{/if}
                </li>
              {/each}
            </ul>
          </div>
        {/if}
      </Card>
      <InlineError message={error} />
      <div class="acts">
        <Button type="submit" loading={busy}>{m.save_goal()}</Button>
        <Button variant="ghost" href="/">{m.cancel()}</Button>
        {#if goal}<button type="button" class="del" onclick={remove}>{m.delete_goal()}</button>{/if}
      </div>
    </form>
  {/if}
</section>

<style>
  .narrow {
    max-width: 720px;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  form :global(.form-card) {
    padding: 20px;
    display: flex;
    flex-direction: column;
    gap: 18px;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  legend {
    font-weight: 600;
    font-size: 14px;
    margin-bottom: 6px;
  }
  .opts {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 18px;
  }
  .radio-row {
    display: flex;
    gap: 8px;
    align-items: center;
    min-height: 44px;
  }
  input[type='radio'] {
    width: 18px;
    height: 18px;
    accent-color: var(--ink);
    margin: 0;
  }
  p {
    margin: 0;
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .pick {
    border: 1px solid var(--border-strong);
    background: var(--surface);
    border-radius: var(--r-pill);
    padding: 8px 14px;
    min-height: 44px;
    font-size: 14px;
    font-weight: 600;
    color: var(--text-2);
  }
  .pick[aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--on-ink);
  }
  .kinds {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .kind {
    flex: 1 1 220px;
    display: flex;
    gap: 10px;
    align-items: flex-start;
    border: 1px solid var(--border-strong);
    border-radius: 10px;
    padding: 12px 14px;
    cursor: pointer;
  }
  .kind.on {
    border: 2px solid var(--ink);
    padding: 11px 13px;
  }
  .kind input {
    margin-top: 3px;
  }
  .d {
    display: block;
    font-size: 13px;
    color: var(--text-2);
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .fld > label {
    font-weight: 600;
    font-size: 14px;
  }
  .inp {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  .hl {
    font-weight: 600;
    font-size: 14px;
  }
  .history {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 14px;
    color: var(--text-2);
  }
  .history li {
    padding: 4px 0;
    border-bottom: 1px solid var(--line);
  }
  .why {
    display: block;
    font-size: 13px;
  }
  .err {
    font-size: 13px;
    color: var(--bad-fg);
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
    align-items: center;
  }
  .del {
    background: none;
    border: 0;
    color: var(--bad-fg);
    text-decoration: underline;
    padding: 6px 4px;
    min-height: 44px;
    font-size: 14px;
  }
</style>
