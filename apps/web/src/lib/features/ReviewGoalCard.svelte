<script lang="ts">
  /** One goal on the check-in review: where it stands, its bar, and what changed since last month. */
  import { type AssetClass } from '@clovolio/core';
  import Badge from '../ui/Badge.svelte';
  import ProgressBar from '../ui/ProgressBar.svelte';
  import type { ReviewGoal } from '../api/types.ts';
  import { classLabel } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let { goal }: { goal: ReviewGoal } = $props();

  const e = $derived(goal.evaluation);
  const isFloor = $derived(goal.kind === 'floor');
  const tracks = $derived(
    goal.measure === 'btc'
      ? m.measure_btc()
      : goal.measure === 'stable_usdt'
        ? m.measure_stable()
        : goal.measure === 'gold_oz'
          ? m.measure_gold()
          : goal.classes.map((c) => classLabel(c as AssetClass)).join(' + '),
  );
  const status = $derived(
    e.broken
      ? m.status_below_floor()
      : isFloor
        ? m.status_kept()
        : e.status === 'reached'
          ? m.status_reached()
          : m.status_in_progress({ pct: String(e.pct) }),
  );
  const tone = $derived(e.broken ? 'bad' : e.ok ? 'ok' : 'neutral');
  const barTone = $derived(e.ok ? 'gold' : e.broken ? 'bad' : 'ink');
  const line = $derived.by(() => {
    if (e.freeAboveFloor) return m.free_above({ amount: fmt.money(e.freeAboveFloor, e.unit) });
    if (e.shortBy) return m.short_of_floor({ amount: fmt.money(e.shortBy, e.unit) });
    if (e.toGo) return m.to_go({ amount: fmt.money(e.toGo, e.unit) });
    return m.target_reached();
  });
  const delta = $derived.by(() => {
    const p = goal.previous;
    if (!p?.change) return null;
    const abs = p.change.abs;
    const month = fmt.monthName(p.month);
    if (abs === '0') return { dir: 'flat' as const, text: m.review_no_change({ month }) };
    const up = !abs.startsWith('-');
    return {
      dir: up ? ('up' as const) : ('down' as const),
      text: m.review_change({ amount: (up ? '+' : '') + fmt.money(abs, e.unit), month }),
    };
  });
</script>

<article class="goal" class:broken={e.broken}>
  <div class="top">
    <span class="kind">{isFloor ? m.goal_floor() : m.goal_target()} · {tracks}</span>
    <Badge {tone}>{status}</Badge>
  </div>
  <h3>{goal.name}</h3>
  <div class="amt">
    <span class="num cur">{fmt.money(e.current, e.unit)}</span>
    <span class="num of">{m.of_amount({ amount: fmt.money(goal.amount, e.unit) })}</span>
  </div>
  <ProgressBar pct={e.pct} tone={barTone} label={m.progress_of({ name: goal.name })} />
  <p class="line num">{line}</p>
  {#if delta}
    <p class="delta num {delta.dir}">
      <span aria-hidden="true">{delta.dir === 'up' ? '▲' : delta.dir === 'down' ? '▼' : '='}</span>
      {delta.text}
    </p>
  {/if}
</article>

<style>
  .goal {
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    padding: 16px;
    display: flex;
    flex-direction: column;
    gap: 8px;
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
    font-weight: 600;
    color: var(--text-3);
  }
  h3 {
    margin: 0;
    font-size: 17px;
  }
  .amt {
    display: flex;
    align-items: baseline;
    gap: 8px;
    flex-wrap: wrap;
  }
  .cur {
    font-size: 24px;
    font-weight: 800;
  }
  .of {
    font-size: 13px;
    color: var(--text-3);
  }
  p {
    margin: 0;
  }
  .line {
    font-size: 14px;
    color: var(--text-2);
  }
  .delta {
    font-size: 13px;
    font-weight: 600;
    border-top: 1px solid var(--line);
    padding-top: 8px;
  }
  .up {
    color: var(--ok-fg);
  }
  .down {
    color: var(--bad-fg);
  }
  .flat {
    color: var(--text-3);
  }
</style>
