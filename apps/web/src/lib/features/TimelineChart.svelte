<script lang="ts">
  /** Stacked monthly bars: liquid net worth in ink, cumulative life events on top (doc 05 §8). */
  import { isZero, percent } from '@clovolio/core';
  import type { Timeline } from '../api/types.ts';
  import { categoryLabel } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let { data }: { data: Timeline } = $props();
  const HEIGHT = 160;
  const base = $derived(data.baseCurrency);
  const px = (v: string | null) => {
    if (!v || isZero(data.max)) return 0;
    return Math.round((percent(v, data.max) * HEIGHT) / 100);
  };
  const first = $derived(data.bars.find((b) => b.liquid));
  const last = $derived([...data.bars].reverse().find((b) => b.liquid));
  const summary = $derived(
    first && last
      ? m.chart_summary({
          from: fmt.month(first.month),
          to: fmt.month(last.month),
          first: fmt.money(first.liquid!, base),
          last: fmt.money(last.liquid!, base),
        })
      : '',
  );
</script>

<div class="legend" aria-hidden="true">
  <span><span class="sw liquid"></span>{m.legend_liquid()}</span>
  <span><span class="sw life"></span>{m.legend_life()}</span>
</div>
<div class="scroll">
  <div class="bars" role="img" aria-label={summary}>
    {#each data.bars as b (b.month)}
      <div class="col">
        <span class="num val">{b.liquid ? fmt.money(b.liquid, base) : '—'}</span>
        <span class="life" style:height="{px(b.lifeCumulative)}px"></span>
        <span class="liquid" style:height="{px(b.liquid)}px"></span>
        <span class="month">{fmt.month(b.month)}</span>
        <span class="marker">
          {#if b.events.length}◆ {categoryLabel(b.events[0]!.category)}{/if}
          {#if b.lowered.length}<span class="low">▼</span>{/if}
        </span>
      </div>
    {/each}
  </div>
</div>
<!-- A table cannot shrink to 1 px, so the wrapper is the hidden box. -->
<div class="sr-only">
  <table>
    <caption>{m.timeline_title()}</caption>
    <thead>
      <tr><th>{m.life_month()}</th><th>{m.legend_liquid()}</th><th>{m.legend_life()}</th></tr>
    </thead>
    <tbody>
      {#each data.bars as b (b.month)}
        <tr>
          <td>{fmt.month(b.month, true)}</td>
          <td>{b.liquid ? fmt.full(b.liquid, base) : '—'}</td>
          <td>
            {fmt.full(b.lifeCumulative, base)}{#each b.events as e (e.id)}
              · {e.name}{/each}{#each b.lowered as l (l.goalName)}
              · {m.floor_lowered_marker({ goal: l.goalName })}{/each}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>
</div>

<style>
  .legend {
    display: flex;
    gap: 16px;
    flex-wrap: wrap;
    font-size: 13px;
    color: var(--text-2);
    margin-bottom: 10px;
  }
  .sw {
    display: inline-block;
    width: 12px;
    height: 12px;
    border-radius: 2px;
    vertical-align: middle;
    margin-right: 6px;
  }
  .sw.liquid,
  .col .liquid {
    background: var(--ink);
  }
  .sw.life,
  .col .life {
    background: var(--life);
  }
  .scroll {
    overflow-x: auto;
  }
  .bars {
    display: flex;
    align-items: flex-end;
    gap: 10px;
    min-height: 230px;
    min-width: max-content;
    /* Months spread across the card (prototype), still scrolling when there are many. */
    justify-content: space-around;
  }
  .col {
    flex: 1 0 56px;
    max-width: 96px;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: flex-end;
  }
  .val {
    font-size: 12px;
    color: var(--text-2);
    margin-bottom: 4px;
    white-space: nowrap;
  }
  .col .life,
  .col .liquid {
    width: 100%;
    max-width: 72px;
    display: block;
  }
  .col .life {
    border-radius: 4px 4px 0 0;
    margin-bottom: 2px;
  }
  .col .liquid {
    border-radius: 0 0 4px 4px;
  }
  .month {
    font-size: 12px;
    font-weight: 600;
    margin-top: 4px;
    white-space: nowrap;
  }
  .marker {
    font-size: 11px;
    color: var(--warn-fg);
    min-height: 14px;
    white-space: nowrap;
  }
  .low {
    color: var(--bad-fg);
    margin-left: 2px;
  }
</style>
