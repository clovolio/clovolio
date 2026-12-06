<script lang="ts">
  import { classifyMoves, type AssetClass } from '@clovolio/core';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { Review, ReviewGoal } from '../lib/api/types.ts';
  import { classLabel, errorText } from '../lib/labels.ts';
  import { navigate, router } from '../lib/router/router.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { flow } from '../lib/stores/checkin-flow.svelte.ts';
  import { fmt, m } from '../lib/i18n.ts';

  const month = router.query.get('month') ?? '';
  let review = $state<Review | null>(null);
  let loadError = $state<string | null>(null);
  let error = $state<string | null>(null);
  let busy = $state(false);

  async function load() {
    loadError = null;
    try {
      if (flow.month !== month || flow.version === null) {
        // Opened directly: pick up the stored draft.
        const c = await unwrap(
          api.GET('/api/v1/checkins/{month}', { params: { path: { month } } }),
        );
        flow.start(month, c.version);
      }
      review = await unwrap(
        api.POST('/api/v1/checkins/{month}/review', {
          params: { path: { month } },
          body: { version: flow.version! },
        }),
      );
      flow.review = review;
      for (const h of review.newHoldings) flow.moves[h.id] ??= 'new_money';
    } catch (e) {
      loadError = errorText(e);
    }
  }
  void load();

  const base = $derived(review?.baseCurrency ?? 'IDR');
  const broken = $derived(review?.goals.filter((g) => g.evaluation.broken) ?? []);
  const signed = (v: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, base);
  const flowSummary = $derived.by(() => {
    if (!review?.newHoldings.length) return null;
    try {
      const all = [
        ...review.newHoldings.map((h) => ({
          id: h.id,
          assetClass: h.assetClass as AssetClass,
          unit: h.unit,
        })),
        ...review.moveSources.map((h) => ({
          id: h.id,
          assetClass: h.assetClass as AssetClass,
          unit: '',
        })),
      ];
      return classifyMoves(
        review.newHoldings.map((h) => ({
          holdingId: h.id,
          source: flow.moves[h.id] ?? 'new_money',
          baseValue: h.baseValue ?? '0',
        })),
        all,
      );
    } catch {
      return null;
    }
  });
  function effect(holdingId: string): string {
    const item = flowSummary?.items.find((i) => i.holdingId === holdingId);
    const h = review!.newHoldings.find((x) => x.id === holdingId)!;
    if (!item || item.effect === 'new_money') return m.effect_new();
    const from = review!.moveSources.find((x) => x.id === item.source)!;
    if (item.effect === 'same_class')
      return m.effect_same({ cls: classLabel(h.assetClass as AssetClass) });
    return m.effect_cross({
      from: classLabel(from.assetClass as AssetClass),
      to: classLabel(h.assetClass as AssetClass),
    });
  }
  const goalLine = (g: ReviewGoal) => {
    const e = g.evaluation;
    const cur = fmt.money(e.current, e.unit);
    return e.ok
      ? m.review_goal_line({ current: cur })
      : m.review_goal_short({ current: cur, short: fmt.money(e.shortBy ?? e.toGo ?? '0', e.unit) });
  };

  async function save() {
    error = null;
    busy = true;
    try {
      await unwrap(
        api.POST('/api/v1/checkins/{month}/save', {
          params: { path: { month } },
          body: { version: flow.version!, moves: flow.moves },
        }),
      );
      flow.clear();
      await app.refreshSummary();
      navigate(`/checkin?month=${month}`, { replace: true });
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.nav_checkin()} · Clovolio</title></svelte:head>

<section class="page">
  {#if loadError}
    <PageError message={loadError} onretry={load} />
  {:else if !review}
    <Skeleton h={28} w="40%" /><Skeleton h={90} r={12} /><Skeleton h={90} r={12} />
  {:else}
    <div>
      <h1>{broken.length ? m.review_title_broken() : m.review_title_kept()}</h1>
      <p class="sub num">
        {#if review.total && review.change && review.previousMonth}
          {m.review_sub({
            month: fmt.monthName(month),
            total: fmt.money(review.total, base),
            change: signed(review.change.abs),
            // Month names read better; add the year only when it differs (prototype copy).
            prev:
              review.previousMonth.slice(0, 4) === month.slice(0, 4)
                ? fmt.monthName(review.previousMonth)
                : fmt.month(review.previousMonth, true),
          })}
        {:else if review.total}
          {m.review_sub_first({
            month: fmt.monthName(month),
            total: fmt.money(review.total, base),
          })}
        {/if}
      </p>
    </div>

    {#each review.goals as g (g.id)}
      <Card class="row {g.evaluation.broken ? 'broken' : ''}">
        <div class="grow">
          <strong>
            {g.name} · {(g.kind === 'floor' ? m.goal_floor() : m.goal_target()).toLowerCase()}
            {fmt.money(g.amount, g.evaluation.unit)}
          </strong>
          <span class="num line">{goalLine(g)}</span>
        </div>
        <Badge tone={g.evaluation.broken ? 'bad' : g.evaluation.ok ? 'ok' : 'neutral'}>
          {g.evaluation.broken
            ? m.status_broken()
            : g.evaluation.ok
              ? m.status_kept()
              : m.status_progress_short()}
        </Badge>
      </Card>
    {/each}

    {#if review.newHoldings.length}
      <Card class="moves">
        <div>
          <h2>{m.new_holdings_title()}</h2>
          <p class="help">{m.new_holdings_sub()}</p>
        </div>
        {#each review.newHoldings as h (h.id)}
          <div class="mrow">
            <div class="grow">
              <strong>{h.name}</strong>
              <span class="num line">
                {classLabel(h.assetClass as AssetClass)} · {fmt.money(h.amount, h.unit)}
              </span>
            </div>
            <label class="sr-only" for="src-{h.id}">{m.source_of_money({ name: h.name })}</label>
            <select id="src-{h.id}" class="inp" bind:value={flow.moves[h.id]}>
              <option value="new_money">{m.source_new_money()}</option>
              {#each review.moveSources.filter((s) => s.id !== h.id) as s (s.id)}<option
                  value={s.id}
                >
                  {m.source_moved_from({ name: s.name })}
                </option>{/each}
            </select>
            <span class="effect">{effect(h.id)}</span>
          </div>
        {/each}
        {#if flowSummary}<p class="num flowline">
            {m.flow_line({
              newMoney: fmt.money(flowSummary.newMoney, base),
              moved: fmt.money(flowSummary.moved, base),
            })}
          </p>{/if}
      </Card>
    {/if}

    <InlineError message={error} />
    <div class="acts">
      {#if broken.length}
        <Button variant="danger" onclick={() => navigate(`/checkin/realign?month=${month}`)}>
          {m.realign_goal({ name: broken[0]!.name })}
        </Button>
      {:else}
        <Button onclick={save} loading={busy}>{m.save_checkin()}</Button>
      {/if}
      <Button variant="ghost" href="/checkin?month={month}">{m.back_to_numbers()}</Button>
    </div>
  {/if}
</section>

<style>
  .page :global(.row) {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 14px 16px;
  }
  .page :global(.row.broken) {
    border: 2px solid var(--bad);
  }
  .grow {
    flex: 1 1 240px;
    min-width: 0;
  }
  .line {
    display: block;
    font-size: 14px;
    color: var(--text-2);
  }
  .page :global(.moves) {
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    border-color: var(--warn-border);
  }
  .page :global(.moves p) {
    margin: 4px 0 0;
  }
  .mrow {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    border-top: 1px solid var(--line);
    padding-top: 12px;
  }
  .inp {
    flex: 1 1 240px;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  .effect {
    flex: 1 1 100%;
    font-size: 13px;
    color: var(--warn-fg);
  }
  .flowline {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
</style>
