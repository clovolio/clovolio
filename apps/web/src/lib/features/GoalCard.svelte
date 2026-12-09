<script lang="ts">
  import {
    MissingRateError,
    cmp,
    convert,
    getUnit,
    isUnitCode,
    isZero,
    percent,
    roundTo,
    type AssetClass,
  } from '@clovolio/core';
  import Badge from '../ui/Badge.svelte';
  import ProgressBar from '../ui/ProgressBar.svelte';
  import type { Goal } from '../api/types.ts';
  import { classLabel } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let {
    goal,
    baseCurrency,
    rates,
    canEdit,
  }: {
    goal: Goal;
    baseCurrency: string;
    rates: Record<string, string>;
    canEdit: boolean;
  } = $props();

  const e = $derived(goal.evaluation);
  const isFloor = $derived(goal.kind === 'floor');
  // Every class in full; more than two read as "4 classes" with the list on hover.
  const classList = $derived(goal.classes.map((c) => classLabel(c as AssetClass)).join(' + '));
  const tracks = $derived(
    goal.measure === 'btc'
      ? m.measure_btc()
      : goal.measure === 'stable_usdt'
        ? m.measure_stable()
        : goal.measure === 'gold_oz'
          ? m.measure_gold()
          : goal.classes.length > 2
            ? m.n_classes({ count: String(goal.classes.length) })
            : classList,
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
  // Floors lead with the headroom; the bar runs to the larger of now and the floor, with the floor
  // marked on it (a kept floor would otherwise always show a full bar).
  const floorView = $derived.by(() => {
    if (!isFloor || e.status === 'no_data') return null;
    const top = cmp(e.current, e.target) > 0 ? e.current : e.target;
    return {
      gap: e.broken ? (e.shortBy ?? '0') : (e.freeAboveFloor ?? '0'),
      fill: percent(e.current, top),
      mark: percent(e.target, top),
      now: m.floor_now_line({
        current: fmt.money(e.current, e.unit),
        floor: fmt.money(e.target, e.unit),
      }),
    };
  });
  // Coin amounts a month are rounded to 5 decimals (0.00058 BTC rather than 0.00058334).
  const perMonth = $derived.by(() => {
    const v = goal.pace?.perMonthNeeded;
    if (!v) return '';
    // Masked goals (viewers) use percents, which are not a unit.
    if (!isUnitCode(e.unit) || getUnit(e.unit).kind !== 'coin') return fmt.money(v, e.unit);
    const r = roundTo(v, 5);
    return fmt.money(isZero(r) ? v : r, e.unit);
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
    <span class="kind" title={goal.classes.length > 2 ? classList : undefined}>{kindLabel}</span>
    <Badge {tone}>{status}</Badge>
  </div>
  <div class="name">
    <h2>{goal.name}</h2>
    {#if canEdit}<a
        class="edit"
        href="/goals/{goal.id}"
        aria-label={m.edit_goal_named({ name: goal.name })}
      >
        {m.edit()}
      </a>{/if}
  </div>
  {#if floorView}
    <div class="amt">
      <span class="num cur" class:short={e.broken}>{fmt.money(floorView.gap, e.unit)}</span>
      <span class="of">{e.broken ? m.below_floor_amt() : m.above_floor()}</span>
    </div>
    <p class="num alt">{approx}{floorView.now}</p>
    <div
      class="fbar"
      class:short={e.broken}
      role="img"
      aria-label="{m.progress_of({ name: goal.name })}: {floorView.now}"
    >
      <span class="fill" style:width="{floorView.fill}%"></span>
      <span class="tick" style:left="{floorView.mark}%"></span>
    </div>
  {:else}
    <div class="amt">
      <span class="num cur">{fmt.money(e.status === 'no_data' ? '0' : e.current, e.unit)}</span>
      <span class="num of">{m.of_amount({ amount: fmt.money(goal.amount, e.unit) })}</span>
    </div>
    <p class="num alt">{e.status === 'no_data' ? '' : approx + pctLine}</p>
    <div class="bar">
      <ProgressBar pct={e.pct} tone={barTone} label={m.progress_of({ name: goal.name })} />
    </div>
    <p class="line">{line}</p>
  {/if}
  {#if goal.pace && goal.targetMonth && !goal.pace.reached}
    <p class="pace num">
      {m.pace_line({
        amount: perMonth,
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
  .cur.short {
    color: var(--bad-fg);
  }
  /* Floor bar: now, with the floor marked; red when below it. */
  .fbar {
    position: relative;
    height: 10px;
    margin: 16px 0 6px;
    border-radius: 5px;
    background: var(--surface-2);
  }
  .fbar .fill {
    position: absolute;
    inset: 0 auto 0 0;
    border-radius: 5px;
    background: var(--gold);
    transform-origin: left;
    animation: grow 800ms var(--ease-fill) both;
  }
  .fbar .tick {
    animation: appear 300ms 500ms ease-out both;
  }
  @keyframes grow {
    from {
      transform: scaleX(0);
    }
  }
  @keyframes appear {
    from {
      opacity: 0;
    }
  }
  .fbar.short .fill {
    background: var(--bad);
  }
  .fbar .tick {
    position: absolute;
    top: -5px;
    bottom: -5px;
    width: 3px;
    margin-left: -1.5px;
    border-radius: 2px;
    background: var(--ink);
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
  .name {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 8px;
    margin-top: 6px;
  }
  .name h2 {
    margin: 0;
  }
  .edit {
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
  .edit:hover {
    text-decoration: underline;
  }
</style>
