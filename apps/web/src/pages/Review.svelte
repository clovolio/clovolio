<script lang="ts">
  import { classifyMoves, type AssetClass } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import ReviewGoalCard from '../lib/features/ReviewGoalCard.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { Review } from '../lib/api/types.ts';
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
  // Floors that broke and have no realign plan for this month yet (a corrected month keeps its plans).
  const needPlan = $derived(broken.filter((g) => !g.planned));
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
  const floors = $derived(review?.goals.filter((g) => g.kind === 'floor') ?? []);
  const targets = $derived(review?.goals.filter((g) => g.kind === 'target') ?? []);
  const counts = $derived(
    [
      floors.length
        ? m.review_floors_kept({
            kept: String(floors.filter((g) => !g.evaluation.broken).length),
            total: String(floors.length),
          })
        : null,
      targets.length
        ? m.review_targets_reached({
            reached: String(targets.filter((g) => g.evaluation.status === 'reached').length),
            total: String(targets.length),
          })
        : null,
    ]
      .filter(Boolean)
      .join(' · '),
  );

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
    <section class="hero" class:bad={broken.length > 0} aria-labelledby="review-title">
      <span class="eyebrow">{m.review_hero_label({ month: fmt.monthName(month) })}</span>
      <h1 id="review-title">{broken.length ? m.review_title_broken() : m.review_title_kept()}</h1>
      {#if review.total}
        <div class="total">
          <span class="num big">{fmt.money(review.total, base)}</span>
          {#if review.change && review.previousMonth}
            <span class="num chip" class:down={review.change.abs.startsWith('-')}>
              {m.review_change({
                amount: signed(review.change.abs),
                month:
                  review.previousMonth.slice(0, 4) === month.slice(0, 4)
                    ? fmt.monthName(review.previousMonth)
                    : fmt.month(review.previousMonth, true),
              })}
            </span>
          {/if}
        </div>
        <span class="caption">{m.review_liquid_label()}</span>
      {/if}
      {#if counts}<p class="counts">{counts}</p>{/if}
    </section>

    {#if floors.length}
      <h2 class="sec">{m.review_floors()}</h2>
      <div class="goals">
        {#each floors as g (g.id)}<ReviewGoalCard goal={g} />{/each}
      </div>
    {/if}
    {#if targets.length}
      <h2 class="sec">{m.review_targets()}</h2>
      <div class="goals">
        {#each targets as g (g.id)}<ReviewGoalCard goal={g} />{/each}
      </div>
    {/if}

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
      {#if needPlan.length}
        <Button variant="danger" onclick={() => navigate(`/checkin/realign?month=${month}`)}>
          {m.realign_goal({ name: needPlan[0]!.name })}
        </Button>
      {:else}
        <Button onclick={save} loading={busy}>{m.save_checkin()}</Button>
      {/if}
      <Button variant="ghost" href="/checkin?month={month}">{m.back_to_numbers()}</Button>
    </div>
  {/if}
</section>

<style>
  .hero {
    background: var(--ink);
    color: var(--on-ink);
    border-radius: var(--r-card);
    padding: 20px 22px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .hero.bad {
    box-shadow: inset 4px 0 0 var(--bad);
  }
  .eyebrow,
  .caption {
    font-size: 13px;
    opacity: 0.85;
  }
  .hero h1 {
    color: var(--on-ink);
    font-size: 26px;
  }
  .total {
    display: flex;
    align-items: center;
    gap: 12px;
    flex-wrap: wrap;
    margin-top: 4px;
  }
  .big {
    font-size: 32px;
    font-weight: 800;
  }
  .chip {
    font-size: 13px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--ok-bg);
    color: var(--ok-fg);
  }
  .chip.down {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .counts {
    margin: 6px 0 0;
    padding-top: 10px;
    border-top: 1px solid color-mix(in srgb, var(--on-ink) 18%, transparent);
    font-size: 14px;
  }
  .sec {
    font-size: 16px;
    margin: 6px 0 -4px;
  }
  .goals {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(300px, 100%), 1fr));
    gap: 12px;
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
