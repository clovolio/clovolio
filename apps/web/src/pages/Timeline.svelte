<script lang="ts">
  import { compareMonths, fiatUnits } from '@clovolio/core';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import TimelineChart from '../lib/features/TimelineChart.svelte';
  import AiSummary from '../lib/features/AiSummary.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { UnitCode } from '../lib/api/types.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { LIFE_CATEGORIES, categoryLabel, errorText } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';

  const data = new Loader(async () => {
    const [tl, notes] = await Promise.all([
      unwrap(api.GET('/api/v1/timeline')),
      unwrap(api.GET('/api/v1/notes', { params: { query: { limit: 50 } } })),
    ]);
    // Life events are owner-only; viewers see the ones on the timeline (masked by the server).
    const life = app.isOwner
      ? (await unwrap(api.GET('/api/v1/life-events'))).items
      : tl.bars
          .flatMap((b) => b.events)
          .map((e) => ({ ...e, amount: e.amountBase, currency: tl.baseCurrency }))
          .reverse();
    return { tl, life, notes: notes.items };
  });

  const now = $derived(app.summary?.currentMonth ?? new Date().toISOString().slice(0, 7));
  const base = $derived(data.data?.tl.baseCurrency ?? app.me?.household.baseCurrency ?? 'IDR');
  const years = $derived(Array.from({ length: 12 }, (_, i) => String(Number(now.slice(0, 4)) - i))); // not money

  let name = $state('');
  let mon = $state(String(new Date().getMonth() + 1).padStart(2, '0'));
  let year = $state(String(new Date().getFullYear()));
  let amount = $state('');
  let currency = $state('');
  // Amounts default to the base currency.
  $effect(() => {
    if (!currency) currency = base;
  });
  let category = $state<(typeof LIFE_CATEGORIES)[number]>('house');
  let msg = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function addEvent(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    msg = null;
    const month = `${year}-${mon}`;
    const amt = fmt.parse(amount);
    if (!name.trim()) return (error = m.err_required());
    if (!amt || amt === '0' || amt.startsWith('-')) return (error = m.err_invalid_amount());
    if (compareMonths(month, now) > 0) return (error = m.err_future_month_event());
    busy = true;
    try {
      await unwrap(
        api.POST('/api/v1/life-events', {
          body: { month, name, category, amount: amt, currency: (currency || base) as UnitCode },
        }),
      );
      const firstMonth = data.data?.tl.bars[0]?.month;
      msg =
        firstMonth && compareMonths(month, firstMonth) < 0
          ? m.life_added_before({ month: fmt.month(month, true) })
          : m.life_added({ month: fmt.month(month, true) });
      name = '';
      amount = '';
      await data.load();
      await app.refreshSummary();
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }

  async function remove(id: string) {
    try {
      await unwrap(api.DELETE('/api/v1/life-events/{id}', { params: { path: { id } } }));
      await data.load();
      await app.refreshSummary();
    } catch (err) {
      error = errorText(err);
    }
  }
</script>

<svelte:head><title>{m.timeline_title()} · Clovolio</title></svelte:head>

<section class="page">
  <div>
    <h1>{m.timeline_title()}</h1>
    <p class="sub">{m.timeline_sub()}</p>
  </div>

  {#if data.error}
    <PageError message={data.error} onretry={() => data.load()} />
  {:else if !data.data}
    <Skeleton h={260} r={12} />
  {:else}
    {#if data.data.tl.bars.length}
      <Card class="chart"><TimelineChart data={data.data.tl} /></Card>
      {#if app.isOwner && app.features.ai && app.summary?.latestMonth}
        <AiSummary month={app.summary.latestMonth} />
      {/if}
    {:else}
      <EmptyState title={m.timeline_empty_title()} text={m.timeline_empty_text()} />
    {/if}

    <div class="grid">
      <Card class="col-card">
        <h2>{m.life_events_title()}</h2>
        {#if !data.data.life.length}<p class="help">{m.life_none()}</p>{/if}
        <ul class="list">
          {#each data.data.life as e (e.id)}
            <li>
              <span>
                <strong>{e.name}</strong><span class="meta">
                  {fmt.month(e.month)} · {categoryLabel(e.category)}
                </span>
              </span>
              <span class="right">
                <span class="num amt">{fmt.money(e.amount, e.currency)}</span>
                {#if app.isOwner}<button
                    type="button"
                    class="x"
                    aria-label={m.delete_event({ name: e.name })}
                    onclick={() => remove(e.id)}
                  >
                    ×
                  </button>{/if}
              </span>
            </li>
          {/each}
        </ul>
        {#if app.isOwner}
          <form onsubmit={addEvent} novalidate>
            <span class="lbl">{m.life_add_title()}</span>
            <label class="sr-only" for="ev-name">{m.life_name()}</label>
            <input
              id="ev-name"
              class="inp grow2"
              bind:value={name}
              placeholder={m.life_name_ph()}
            />
            <div class="row">
              <label class="sr-only" for="ev-month">{m.life_month()}</label>
              <select id="ev-month" class="inp" bind:value={mon}>
                {#each Array.from( { length: 12 }, (_, i) => String(i + 1).padStart(2, '0') ) as mm (mm)}<option
                    value={mm}
                  >
                    {fmt.month(`2000-${mm}`, true).split(' ')[0]}
                  </option>{/each}
              </select>
              <label class="sr-only" for="ev-year">{m.life_year()}</label>
              <select id="ev-year" class="inp" bind:value={year}>
                {#each years as y (y)}<option value={y}>{y}</option>{/each}
              </select>
            </div>
            <div class="row">
              <div class="grow2">
                <label class="sr-only" for="ev-amount">{m.amount()}</label>
                <MoneyInput
                  id="ev-amount"
                  currencyLabel={m.currency_label()}
                  bind:value={amount}
                  bind:currency
                  currencies={[base, ...fiatUnits().filter((c) => c !== base)]}
                  compact
                />
              </div>
              <label class="sr-only" for="ev-cat">{m.life_category()}</label>
              <select id="ev-cat" class="inp" bind:value={category}>
                {#each LIFE_CATEGORIES as c (c)}<option value={c}>{categoryLabel(c)}</option>{/each}
              </select>
            </div>
            <InlineError message={error} />
            {#if msg}<p class="help">{msg}</p>{/if}
            <Button type="submit" full loading={busy}>{m.add_event()}</Button>
          </form>
        {/if}
      </Card>

      <Card class="col-card">
        <h2>{m.notes_title()}</h2>
        {#if !data.data.notes.length}<p class="help">{m.notes_none()}</p>{/if}
        <ul class="notes">
          {#each data.data.notes as n (n.id)}
            <li>
              <Badge tone={n.kind === 'lesson' ? 'bad' : 'neutral'}>
                {n.kind === 'lesson' ? m.tag_lesson() : m.tag_note()}
              </Badge>
              <strong>{fmt.month(n.month)}{n.goalName ? ` · ${n.goalName}` : ''}</strong>
              <span class="text">{n.text}</span>
            </li>
          {/each}
        </ul>
      </Card>
    </div>
  {/if}
</section>

<style>
  .page :global(.chart) {
    padding: 18px;
  }
  .page :global(.col-card) {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  .grid {
    --min: 300px;
  }
  .list,
  .notes {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .list li {
    display: flex;
    justify-content: space-between;
    gap: 10px;
    font-size: 14px;
    border-bottom: 1px solid var(--line);
    padding: 6px 0;
    align-items: center;
  }
  .meta {
    display: block;
    color: var(--text-2);
    font-size: 13px;
  }
  .right {
    display: flex;
    align-items: center;
    gap: 4px;
  }
  .amt {
    font-weight: 700;
    white-space: nowrap;
  }
  .x {
    border: 0;
    background: none;
    font-size: 18px;
    color: var(--text-2);
    min-width: 44px;
    min-height: 44px;
  }
  .notes li {
    font-size: 14px;
    border-bottom: 1px solid var(--line);
    padding: 8px 0;
    overflow-wrap: anywhere;
  }
  .text {
    display: block;
    margin-top: 4px;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  .lbl {
    font-size: 13px;
    font-weight: 700;
    color: var(--text-2);
    margin-top: 4px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .inp {
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  /* Flex sizes only inside the side-by-side rows (in the column form they would set heights). */
  .row .inp {
    flex: 1 1 100px;
  }
  .row .grow2 {
    flex: 2 1 180px;
    min-width: 0;
  }
  p {
    margin: 0;
  }
</style>
