<script lang="ts">
  import { change, compareMonths, fiatUnits, isZero } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import TimelineChart from '../lib/features/TimelineChart.svelte';
  import HistoryStats from '../lib/features/HistoryStats.svelte';
  import AiSummary from '../lib/features/AiSummary.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { UnitCode } from '../lib/api/types.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { LIFE_CATEGORIES, categoryLabel, errorText } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';
  import { yearPage } from '../lib/timeline-view.ts';
  import { tick } from 'svelte';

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
  let showForm = $state(false);

  // One row per month, newest first: saved total and change, life events, lowered floors, notes.
  const feed = $derived.by(() => {
    const d = data.data;
    if (!d) return [];
    const bars = new Map(d.tl.bars.map((b) => [b.month, b]));
    const months = new Set([
      ...d.tl.bars
        .filter((b) => b.liquid || b.events.length || b.lowered.length)
        .map((b) => b.month),
      ...d.life.map((e) => e.month),
      ...d.notes.map((n) => n.month),
    ]);
    const sorted = [...months].sort((a, b) => compareMonths(b, a));
    const withTotal = d.tl.bars.filter((b) => b.liquid);
    return sorted.map((month) => {
      const b = bars.get(month);
      const i = withTotal.findIndex((x) => x.month === month);
      const prev = i > 0 ? withTotal[i - 1]!.liquid : null;
      return {
        month,
        total: b?.liquid ?? null,
        change: !d.tl.masked && b?.liquid && prev ? change(b.liquid, prev) : null,
        events: d.life.filter((e) => e.month === month),
        lowered: b?.lowered ?? [],
        notes: d.notes.filter((n) => n.month === month),
      };
    });
  });

  // Events oldest first, numbered by month: the chart's pins carry the same numbers.
  const events = $derived.by(() => {
    const d = data.data;
    if (!d) return [];
    const totals = new Map(d.tl.bars.map((b) => [b.month, b.liquid]));
    const sorted = [...d.life].sort((a, b) => compareMonths(a.month, b.month));
    const months = [...new Set(sorted.map((e) => e.month))];
    return sorted.map((e) => ({
      ...e,
      no: months.indexOf(e.month) + 1,
      total: totals.get(e.month) ?? null,
    }));
  });
  const pins = $derived(new Map(events.map((e) => [e.month, e.no])));

  // Month by month shows one year at a time, the latest first.
  let listYear = $state<string | null>(null);
  const page = $derived(
    yearPage(
      feed.map((r) => r.month),
      listYear,
    ),
  );
  const shown = $derived(feed.filter((r) => r.month.slice(0, 4) === page.year));
  const yearSum = $derived.by(() => {
    const totals = shown.filter((r) => r.total);
    const last = totals[0];
    const first = totals.at(-1);
    return {
      first,
      last: last && first && last.month !== first.month ? last : null,
      change:
        last && first && last.month !== first.month ? change(last.total!, first.total!) : null,
      events: shown.reduce((c, r) => c + r.events.length, 0),
    };
  });
  const yearRange = $derived(
    [yearSum.first, yearSum.last]
      .filter((r) => !!r)
      .map((r) => `${fmt.month(r.month)} ${fmt.money(r.total!, base)}`)
      .join(' → '),
  );

  /** Pager at the bottom of the list: open the year and go back to the top of the list. */
  async function turnPage(year: string) {
    listYear = year;
    await tick();
    document.getElementById('tl-list')?.scrollIntoView({ block: 'start' });
  }

  async function showMonth(month: string) {
    listYear = month.slice(0, 4);
    await tick();
    const el = document.getElementById(`tl-${month}`);
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    el?.focus({ preventScroll: true });
  }

  async function addEvent(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    msg = null;
    const month = `${year}-${mon}`;
    const amt = fmt.parse(amount);
    if (!name.trim()) return (error = m.err_required());
    // An empty amount records a fact.
    if (amount.trim() && (!amt || amt.startsWith('-'))) return (error = m.err_invalid_amount());
    if (compareMonths(month, now) > 0) return (error = m.err_future_month_event());
    busy = true;
    try {
      await unwrap(
        api.POST('/api/v1/life-events', {
          body: {
            month,
            name,
            category,
            amount: amount.trim() ? amt! : '',
            currency: (currency || base) as UnitCode,
          },
        }),
      );
      const firstMonth = data.data?.tl.bars[0]?.month;
      msg =
        firstMonth && compareMonths(month, firstMonth) < 0
          ? m.life_added_before({ month: fmt.month(month, true) })
          : m.life_added({ month: fmt.month(month, true) });
      listYear = year; // show the new event in the list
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
      <HistoryStats data={data.data.tl} />
      <Card class="chart">
        <TimelineChart
          data={data.data.tl}
          {pins}
          onpin={showMonth}
          onselect={(month) => (listYear = month.slice(0, 4))}
        />
      </Card>
      {#if app.isOwner && app.features.ai && app.summary?.latestMonth}
        <AiSummary month={app.summary.latestMonth} />
      {/if}
    {:else}
      <EmptyState title={m.timeline_empty_title()} text={m.timeline_empty_text()} />
    {/if}

    {#if app.isOwner}
      {#if showForm}
        <Card class="col-card">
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
                  describedby="ev-amount-help"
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
            <p class="help" id="ev-amount-help">{m.life_amount_help()}</p>
            <InlineError message={error} />
            {#if msg}<p class="help">{msg}</p>{/if}
            <div class="facts">
              <Button type="submit" loading={busy}>{m.add_event()}</Button>
              <Button variant="ghost" onclick={() => (showForm = false)}>{m.cancel()}</Button>
            </div>
          </form>
        </Card>
      {:else}
        <button type="button" class="xlink" onclick={() => (showForm = true)}>
          {m.add_life_event_link()}
        </button>
      {/if}
      {#if msg && !showForm}<p class="help">{msg}</p>{/if}
    {/if}

    {#if events.length}
      <h2 class="sec">{m.events_title()}</h2>
      <Card class="events">
        <table>
          <thead>
            <tr>
              <th scope="col"><span class="sr-only">#</span></th>
              <th scope="col">{m.events_col_event()}</th>
              <th scope="col" class="r">{m.events_col_amount()}</th>
              <th scope="col" class="r">{m.events_col_total()}</th>
            </tr>
          </thead>
          <tbody>
            {#each events as e (e.id)}
              <tr>
                <td><span class="no">{e.no}</span></td>
                <td>
                  {e.name}
                  <span class="emonth">{fmt.month(e.month)}</span>
                </td>
                <td class="r num">
                  {#if isZero(e.amount)}<span class="fact">{m.life_fact()}</span>{:else}{fmt.money(
                      e.amount,
                      e.currency,
                    )}{/if}
                </td>
                <td class="r num">{e.total ? fmt.money(e.total, base) : '—'}</td>
              </tr>
            {/each}
          </tbody>
        </table>
      </Card>
    {/if}

    {#if feed.length}
      <h2 class="sec" id="tl-list">{m.timeline_feed_title()}</h2>
      {#if page.years.length > 1}
        <div class="years" role="group" aria-label={m.year_filter_label()}>
          {#each page.years as y (y)}
            <button
              type="button"
              class="ychip"
              aria-pressed={y === page.year}
              onclick={() => (listYear = y)}
            >
              {y}
            </button>
          {/each}
        </div>
      {/if}
      {#if yearSum.first}
        <p class="ysum num">
          <span>{yearRange}</span>
          {#if yearSum.change && !data.data.tl.masked}
            <span class="chg" class:down={yearSum.change.abs.startsWith('-')}>
              {(yearSum.change.abs.startsWith('-') ? '' : '+') +
                fmt.money(yearSum.change.abs, base)}
            </span>
          {:else if yearSum.change?.pct}
            <span class="chg" class:down={yearSum.change.abs.startsWith('-')}>
              {fmt.pct(yearSum.change.pct, true)}
            </span>
          {/if}
          {#if yearSum.events}· {m.year_events({ count: yearSum.events })}{/if}
        </p>
      {/if}
      <Card class="feed">
        <ol>
          {#each shown as row (row.month)}
            <li id="tl-{row.month}" tabindex="-1">
              <div class="mhead">
                <strong>{fmt.month(row.month, true)}</strong>
                {#if row.change}
                  <span class="num chg" class:down={row.change.abs.startsWith('-')}>
                    {(row.change.abs.startsWith('-') ? '' : '+') + fmt.money(row.change.abs, base)}
                  </span>
                {/if}
                <span class="num mtotal">{row.total ? fmt.money(row.total, base) : '—'}</span>
                {#if app.isOwner && row.total}<a
                    class="medit"
                    href="/checkin?month={row.month}"
                    aria-label={m.edit_this_month({ month: fmt.month(row.month, true) })}
                  >
                    {m.edit()}
                  </a>{/if}
              </div>
              {#each row.events as e (e.id)}
                <div class="item">
                  <span class="tag life">{categoryLabel(e.category)}</span>
                  <span class="itext">{e.name}</span>
                  {#if !isZero(e.amount)}<span class="num iamt">
                      {fmt.money(e.amount, e.currency)}
                    </span>{/if}
                  {#if app.isOwner}<button
                      type="button"
                      class="x"
                      aria-label={m.delete_event({ name: e.name })}
                      onclick={() => remove(e.id)}
                    >
                      ×
                    </button>{/if}
                </div>
              {/each}
              {#each row.lowered as l (l.goalName)}
                <div class="item">
                  <span class="tag low">{m.tag_floor_lowered()}</span>
                  <span class="itext num">
                    {l.goalName}: {fmt.money(l.from, base)} → {fmt.money(l.to, base)}
                  </span>
                </div>
              {/each}
              {#each row.notes as n (n.id)}
                <div class="item">
                  <span class="tag" class:lesson={n.kind === 'lesson'}>
                    {n.kind === 'lesson' ? m.tag_lesson() : m.tag_note()}
                  </span>
                  <span class="itext">{n.goalName ? `${n.goalName}: ` : ''}{n.text}</span>
                </div>
              {/each}
            </li>
          {/each}
        </ol>
      </Card>
      {#if page.newer || page.older}
        <div class="ypager">
          {#if page.newer}<button type="button" class="xlink" onclick={() => turnPage(page.newer!)}>
              ← {m.year_newer({ year: page.newer })}
            </button>{:else}<span></span>{/if}
          {#if page.older}<button type="button" class="xlink" onclick={() => turnPage(page.older!)}>
              {m.year_older({ year: page.older })} →
            </button>{/if}
        </div>
      {/if}
    {/if}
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
  .xlink {
    align-self: flex-start;
    background: none;
    border: 0;
    padding: 0 2px;
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
  }
  .facts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .sec {
    font-size: 16px;
    margin: 4px 0 -6px;
  }
  .page :global(.events) {
    padding: 6px 18px;
  }
  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 14px;
  }
  th {
    text-align: left;
    font-size: 12px;
    font-weight: 700;
    color: var(--text-2);
    padding: 8px 6px;
  }
  td {
    padding: 8px 6px;
    border-top: 1px solid var(--line);
    vertical-align: top;
    overflow-wrap: anywhere;
  }
  .r {
    text-align: right;
  }
  .emonth {
    display: block;
    font-size: 12px;
    color: var(--text-2);
  }
  td.r {
    white-space: nowrap;
  }
  .no {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    border: 1.5px solid var(--gold);
    background: var(--warn-bg);
    font-size: 12px;
    font-weight: 800;
  }
  .fact {
    color: var(--text-2);
    font-weight: 400;
  }
  ol > li:focus {
    outline: none;
  }
  ol > li:focus-visible {
    outline: 2px solid var(--ink);
    outline-offset: 2px;
  }
  .years {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .ychip {
    min-height: 44px;
    min-width: 64px;
    padding: 0 14px;
    border-radius: 999px;
    border: 1px solid var(--border-strong);
    background: var(--surface);
    color: var(--ink);
    font-weight: 700;
  }
  .ychip[aria-pressed='true'] {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--on-ink);
  }
  .ysum {
    font-size: 13px;
    color: var(--text-2);
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .ypager {
    display: flex;
    justify-content: space-between;
    gap: 12px;
  }
  .page :global(.feed) {
    padding: 4px 18px;
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  ol > li {
    padding: 12px 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  ol > li + li {
    border-top: 1px solid var(--line);
  }
  .mhead {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .mtotal {
    margin-left: auto;
    font-weight: 800;
    font-size: 16px;
  }
  .medit {
    font-size: 13px;
    font-weight: 700;
    color: var(--ink);
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
  }
  .chg {
    font-size: 12px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--ok-bg);
    color: var(--ok-fg);
  }
  .chg.down {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .item {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 14px;
  }
  .tag {
    flex: none;
    font-size: 11px;
    font-weight: 700;
    padding: 2px 8px;
    border-radius: 999px;
    background: var(--surface-2);
    color: var(--text-2);
  }
  .tag.life {
    background: var(--cls-gold);
    color: var(--ink);
  }
  .tag.low,
  .tag.lesson {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .itext {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--text-2);
  }
  .iamt {
    font-weight: 700;
  }
  .x {
    border: 0;
    background: none;
    font-size: 18px;
    color: var(--text-2);
    min-width: 44px;
    min-height: 44px;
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
