<script lang="ts">
  import Button from '../lib/ui/Button.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import Slot from '../lib/Slot.svelte';
  import GoalCard from '../lib/features/GoalCard.svelte';
  import SummaryStrip from '../lib/features/SummaryStrip.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { fmt, m } from '../lib/i18n.ts';

  const goals = new Loader(() => unwrap(api.GET('/api/v1/goals')));
  void app.refreshSummary();
  // Cooling-off reminder: the first buy still waiting for a decision.
  let cooling = $state<{ what: string; until: string | null; ended: boolean } | null>(null);
  if (app.isOwner)
    // Optional reminder: without an answer the page simply shows no cooling-off note.
    void unwrap(api.GET('/api/v1/buys'))
      .then((r) => {
        const b = r.items.find((x) => x.status === 'cooling');
        cooling = b ? { what: b.what, until: b.coolingUntil, ended: b.coolingEnded } : null;
      })
      .catch(() => (cooling = null));

  const coach = $derived.by(() => {
    const c = goals.data?.coach;
    if (!c) return '';
    if (c.kind === 'floor_broken') return m.coach_floor_broken({ name: c.goalName ?? '' });
    if (c.kind === 'all_safe') return m.coach_all_safe();
    if (c.kind === 'no_data') return m.coach_no_data();
    return m.coach_no_goals();
  });
  const s = $derived(app.summary);
  const floors = $derived(goals.data?.items.filter((g) => g.kind === 'floor') ?? []);
  const targets = $derived(goals.data?.items.filter((g) => g.kind === 'target') ?? []);
  const counts = $derived(
    goals.data?.latestMonth
      ? [
          floors.length
            ? m.floors_safe({
                safe: String(floors.filter((g) => g.evaluation.ok).length),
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
          .join(' · ')
      : '',
  );
</script>

<svelte:head><title>{m.goals_title()} · Clovolio</title></svelte:head>

<section class="page">
  <div class="head">
    <div class="title">
      <h1>{m.goals_title()}</h1>
      <p class="sub">{coach}</p>
    </div>
    {#if app.isOwner}
      <div class="acts">
        <Button variant="ghost" href="/buy">{m.nav_buy()}</Button>
        {#if s?.editing}
          <Button href="/checkin?month={s.editing}">
            {m.finish_editing({ month: fmt.monthName(s.editing) })}
          </Button>
        {:else if s?.due}
          <Button href="/checkin">
            {m.start_checkin({ month: fmt.monthName(s.currentMonth) })}
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  {#if s}<SummaryStrip {s} {counts} />{/if}
  {#if goals.data?.masked}<p class="help">{m.masked_note()}</p>{/if}
  {#if cooling}
    <a class="cooling" href="/buy">
      {cooling.ended
        ? m.buy_cooling_banner_ended({ what: cooling.what })
        : m.buy_cooling_banner({ what: cooling.what, date: fmt.dateTime(cooling.until ?? '') })}
    </a>
  {/if}

  {#if goals.error}
    <PageError message={goals.error} onretry={() => goals.load()} />
  {:else if goals.loading && !goals.data}
    <div class="grid" aria-busy="true">
      <Skeleton h={250} r={12} /><Skeleton h={250} r={12} /><Skeleton h={250} r={12} />
    </div>
  {:else if goals.data && goals.data.items.length === 0}
    <EmptyState title={m.empty_goals_title()} text={m.empty_goals_text()}>
      {#if app.isOwner}<Button href="/goals/new">{m.add_goal()}</Button>{/if}
    </EmptyState>
  {:else if goals.data}
    {#snippet cards(list: typeof floors)}
      {#each list as g (g.id)}
        <GoalCard
          goal={g}
          baseCurrency={s?.baseCurrency ?? app.me?.household.baseCurrency ?? 'IDR'}
          rates={s?.rates ?? {}}
          canEdit={app.isOwner}
        />
      {/each}
    {/snippet}
    {#if floors.length}
      <h2 class="sec">{m.review_floors()}</h2>
      <div class="grid">{@render cards(floors)}</div>
    {/if}
    {#if targets.length}
      <h2 class="sec">{m.review_targets()}</h2>
    {/if}
    <div class="grid">
      {@render cards(targets)}
      {#if app.isOwner}
        <a class="addcard" href="/goals/new">
          <span class="plus" aria-hidden="true">+</span>
          <span>{m.add_goal()}</span>
          <span class="hint">{m.add_goal_sub()}</span>
        </a>
      {/if}
    </div>
  {/if}

  <Slot name="goals.after" />
</section>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 14px;
    align-items: flex-end;
    justify-content: space-between;
  }
  /* The coach line wraps; the two buttons stay to the right. */
  .title {
    flex: 1 1 320px;
    min-width: 0;
  }
  /* Keep card width when a group has one or two goals. */
  .grid {
    grid-template-columns: repeat(auto-fill, minmax(min(280px, 100%), 1fr));
  }
  .sec {
    font-size: 16px;
    margin: 4px 0 -6px;
  }
  .cooling {
    display: block;
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    border-radius: 10px;
    padding: 12px 14px;
    font-size: 14px;
    color: var(--warn-fg);
    text-decoration: none;
    min-height: 44px;
  }
  .cooling:hover {
    border-color: var(--warn-fg);
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .addcard {
    border: 2px dashed var(--border-strong);
    border-radius: 14px;
    min-height: 120px;
    font-weight: 700;
    color: var(--text-2);
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 6px;
    text-decoration: none;
    padding: 16px;
    text-align: center;
  }
  .addcard:hover {
    border-color: var(--ink);
    color: var(--ink);
  }
  .plus {
    width: 36px;
    height: 36px;
    border-radius: 50%;
    background: var(--tint);
    color: var(--ink);
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 22px;
    line-height: 1;
  }
  .hint {
    font-size: 13px;
    font-weight: 400;
    color: var(--text-3);
  }
  @media (max-width: 760px) {
    .acts {
      width: 100%;
    }
    .acts :global(.btn) {
      flex: 1 1 150px;
    }
  }
</style>
