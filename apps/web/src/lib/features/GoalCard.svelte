<script lang="ts">
  import { MissingRateError, convert, type AssetClass } from '@clovolio/core';
  import Badge from '../ui/Badge.svelte';
  import ProgressBar from '../ui/ProgressBar.svelte';
  import type { Goal } from '../api/types.ts';
  import { classLabel } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let {
    goal,
    baseCurrency,
    rates,
    latestMonth,
    canEdit,
  }: {
    goal: Goal;
    baseCurrency: string;
    rates: Record<string, string>;
    latestMonth: string | null;
    canEdit: boolean;
  } = $props();

  const e = $derived(goal.evaluation);
  const isFloor = $derived(goal.kind === 'floor');
  const tracks = $derived(
    goal.measure === 'btc'
      ? m.measure_btc()
      : goal.measure === 'stable_usdt'
        ? m.measure_stable()
        : goal.classes.map((c) => classLabel(c as AssetClass)).join(' + '),
  );
  const kindLabel = $derived(`${isFloor ? m.goal_floor() : m.goal_target()} · ${tracks}`);
  const status = $derived(
    {
      safe: m.status_safe,
      reached: m.status_reached,
      below_floor: m.status_below_floor,
      in_progress: () => m.status_in_progress({ pct: String(e.pct) }),
      no_data: m.status_no_data,
    }[e.status](),
  );
  const tone = $derived(
    e.status === 'safe' || e.status === 'reached'
      ? 'ok'
      : e.status === 'below_floor'
        ? 'bad'
        : 'neutral',
  );
  const barTone = $derived(e.ok ? 'gold' : e.broken ? 'bad' : 'ink');
  const approx = $derived.by(() => {
    if (e.unit === baseCurrency || e.status === 'no_data') return '';
    try {
      return (
        '≈ ' + fmt.money(convert(e.current, e.unit, baseCurrency, rates), baseCurrency) + ' · '
      );
    } catch (err) {
      if (err instanceof MissingRateError) return '';
      throw err;
    }
  });
  const pctLine = $derived(
    isFloor ? m.pct_of_floor({ pct: String(e.pct) }) : m.pct_of_target({ pct: String(e.pct) }),
  );
  const plan = $derived.by(() => {
    const p = goal.plan;
    if (!p) return null;
    const d = p.details as Record<string, string | number | null>;
    const unit = String(d.unit ?? e.unit);
    const need = { move: d.amount, save: d.perMonth, lower: d.newAmount }[p.option];
    if (need === undefined || need === null) return null;
    if (p.option === 'move') return m.plan_move({ amount: fmt.money(String(d.amount), unit) });
    if (p.option === 'save')
      return m.plan_save({
        amount: fmt.money(String(d.perMonth), unit),
        months: String(d.months),
        month: fmt.month(String(d.backBy)),
      });
    return m.plan_lower({ amount: fmt.money(String(d.newAmount), unit) });
  });
  const showLesson = $derived(!!goal.lesson && (!e.ok || !!goal.plan));
  const line = $derived.by(() => {
    if (e.status === 'no_data') return m.goal_no_data_line();
    if (e.freeAboveFloor) return m.free_above({ amount: fmt.money(e.freeAboveFloor, e.unit) });
    if (e.shortBy) return m.short_of_floor({ amount: fmt.money(e.shortBy, e.unit) });
    if (e.toGo) return m.to_go({ amount: fmt.money(e.toGo, e.unit) });
    return m.target_reached();
  });
</script>

<article class="goal" class:broken={e.broken}>
  <div class="top">
    <span class="kind">{kindLabel}</span>
    <Badge {tone}>{status}</Badge>
  </div>
  <h2>{goal.name}</h2>
  <div class="amt">
    <span class="num cur">{fmt.money(e.status === 'no_data' ? '0' : e.current, e.unit)}</span>
    <span class="num of">{m.of_amount({ amount: fmt.money(goal.amount, e.unit) })}</span>
  </div>
  <p class="num alt">{e.status === 'no_data' ? '' : approx + pctLine}</p>
  <div class="bar">
    <ProgressBar pct={e.pct} tone={barTone} label={m.progress_of({ name: goal.name })} />
  </div>
  <p class="line">{line}</p>
  {#if goal.pace && goal.targetMonth && !goal.pace.reached}
    <p class="pace num">
      {m.pace_line({
        amount: fmt.money(goal.pace.perMonthNeeded, e.unit),
        month: fmt.month(goal.targetMonth),
      })}
      {#if goal.pace.onPace === true}<Badge tone="ok">
          {m.pace_on()}
        </Badge>{:else if goal.pace.onPace === false && goal.pace.behindBy}<Badge>
          {m.pace_behind({ amount: fmt.money(goal.pace.behindBy, e.unit) })}
        </Badge>{/if}
    </p>
  {/if}
  {#if plan}<p class="box plan"><strong>{m.plan_label()}</strong> {plan}</p>{/if}
  {#if showLesson && goal.lesson}<p class="box lesson">
      <strong>{m.ingat()}</strong>
      {m.ingat_goal({ month: fmt.month(goal.lesson.month), text: goal.lesson.text })}
    </p>{/if}
  <div class="footwrap">
    <div class="foot">
      <span>{latestMonth ? m.updated_month({ month: fmt.month(latestMonth) }) : ''}</span>
      {#if canEdit}<a href="/goals/{goal.id}" aria-label={m.edit_goal_named({ name: goal.name })}>
          {m.edit()}
        </a>{/if}
    </div>
  </div>
</article>

<style>
  .goal {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: 18px 18px 12px;
    display: flex;
    flex-direction: column;
    min-width: 0;
  }
  .broken {
    border: 2px solid var(--bad);
  }
  .top {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
  }
  .kind {
    font-size: 12px;
    font-weight: 700;
    color: var(--text-3);
    min-width: 0;
    overflow-wrap: anywhere;
  }
  h2 {
    margin: 14px 0 0;
    font-size: 17px;
    line-height: 1.3;
  }
  .amt {
    display: flex;
    align-items: baseline;
    flex-wrap: wrap;
    gap: 4px 8px;
    margin-top: 4px;
  }
  .cur {
    font-size: 28px;
    font-weight: 800;
    line-height: 1.15;
    letter-spacing: -0.01em;
  }
  .of {
    font-size: 14px;
    color: var(--text-3);
  }
  .alt {
    margin: 4px 0 0;
    font-size: 13px;
    color: var(--text-3);
    min-height: 18px;
  }
  .bar {
    margin-top: 14px;
  }
  .line {
    margin: 10px 0 0;
    font-size: 14px;
    color: var(--text-2);
    line-height: 1.45;
  }
  .pace {
    margin: 6px 0 0;
    font-size: 14px;
    color: var(--text-2);
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    align-items: center;
  }
  .box {
    margin: 12px 0 0;
    font-size: 14px;
    border-radius: 10px;
    padding: 10px 12px;
    overflow-wrap: anywhere;
  }
  .plan {
    background: var(--warn-bg);
    color: var(--warn-fg);
  }
  .lesson {
    background: var(--surface-2);
  }
  .footwrap {
    margin-top: auto;
    padding-top: 14px;
  }
  .foot {
    display: flex;
    justify-content: space-between;
    align-items: center;
    border-top: 1px solid var(--line);
    padding-top: 6px;
    font-size: 12px;
    color: var(--text-3);
  }
  .foot a {
    color: var(--ink);
    font-weight: 700;
    font-size: 14px;
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    text-decoration: none;
  }
  .foot a:hover {
    text-decoration: underline;
  }
</style>
