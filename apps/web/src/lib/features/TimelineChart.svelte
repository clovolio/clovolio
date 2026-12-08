<script lang="ts">
  /**
   * Liquid net worth as a line, with a dashed line that adds back money put into life events, a
   * peak line, and a numbered pin on each month with events (the same numbers as the events list).
   * Pins are buttons; the hidden table below carries every value for screen readers.
   */
  import { historyStats, isZero, percent } from '@clovolio/core';
  import type { Timeline } from '../api/types.ts';
  import { fmt, m } from '../i18n.ts';

  let {
    data,
    pins,
    onpin,
  }: { data: Timeline; pins: Map<string, number>; onpin: (month: string) => void } = $props();

  const H = 240;
  const TOP = 64;
  const BOTTOM = 26;
  const LEFT = 64;
  const RIGHT = 30;
  let cw = $state(640);
  let scroller = $state<HTMLDivElement>();
  const base = $derived(data.baseCurrency);
  const n = $derived(data.bars.length);
  // Fill the card; scroll sideways only once months get closer than 8 px.
  const W = $derived(Math.max(cw, LEFT + RIGHT + n * 8));
  const plotW = $derived(W - LEFT - RIGHT);
  const plotH = H - TOP - BOTTOM;
  // When the chart is wider than the card, start at the latest months.
  $effect(() => {
    if (scroller && W > cw) scroller.scrollLeft = W;
  });
  const x = (i: number) => LEFT + (n > 1 ? (i * plotW) / (n - 1) : plotW / 2);
  // Pixel positions only: shares of the tallest month, never money.
  const pct = (v: string | null) => (!v || isZero(data.max) ? 0 : percent(v, data.max));
  const y = (p: number) => TOP + plotH - (p * plotH) / 100;

  /** One path per run of months that have a total (a missing total breaks the line). */
  function path(value: (b: Timeline['bars'][number]) => number | null): string {
    let d = '';
    let open = false;
    data.bars.forEach((b, i) => {
      const v = value(b);
      if (v === null) return void (open = false);
      d += `${open ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      open = true;
    });
    return d;
  }
  const liquid = $derived(path((b) => (b.liquid ? pct(b.liquid) : null)));
  const withLife = $derived(
    isZero(data.lifeTotal)
      ? ''
      : path((b) => (b.liquid ? pct(b.liquid) + pct(b.lifeCumulative) : null)),
  );
  const stats = $derived(historyStats(data.bars.map((b) => ({ month: b.month, total: b.liquid }))));
  const peakY = $derived(stats ? y(pct(stats.peak.total)) : null);
  // Pins sit above both lines; a pin close to the one before it moves up a row.
  const pinAt = $derived.by(() => {
    const out: [string, { left: number; top: number }][] = [];
    let prev: { left: number; row: number } | null = null;
    data.bars.forEach((b, i) => {
      if (!pins.get(b.month) || !b.events.length) return;
      const left = x(i);
      const row = prev && left - prev.left < 26 ? prev.row + 1 : 0;
      const p = b.liquid ? pct(b.liquid) + pct(b.lifeCumulative) : 0;
      out.push([b.month, { left, top: y(p) - 32 - row * 26 }]);
      prev = { left, row };
    });
    return new Map(out);
  });
  // Month labels at least 64 px apart.
  const step = $derived(Math.max(1, Math.ceil(64 / (n > 1 ? plotW / (n - 1) : plotW))));

  const summary = $derived(
    stats && data.bars.find((b) => b.liquid)
      ? m.chart_summary({
          from: fmt.month(data.bars.find((b) => b.liquid)!.month),
          to: fmt.month(stats.latest.month),
          first: fmt.money(data.bars.find((b) => b.liquid)!.liquid!, base),
          last: fmt.money(stats.latest.total, base),
        })
      : '',
  );
</script>

<div class="legend" aria-hidden="true">
  <span><span class="sw liquid"></span>{m.legend_liquid()}</span>
  {#if withLife}<span><span class="sw life"></span>{m.legend_life()}</span>{/if}
  <span><span class="sw peak"></span>{m.legend_peak()}</span>
</div>
<div class="scroll" bind:clientWidth={cw} bind:this={scroller}>
  <div class="plot" style:width="{W}px" style:height="{H}px">
    <svg width={W} height={H} role="img" aria-label={summary}>
      <line class="axis" x1={LEFT} x2={W - RIGHT} y1={y(0)} y2={y(0)} />
      <text class="tick" x={LEFT - 8} y={y(0) + 4} text-anchor="end">0</text>
      {#if stats && peakY !== null}
        <line class="peak" x1={LEFT} x2={W - RIGHT} y1={peakY} y2={peakY} />
        <text class="tick" x={LEFT - 8} y={peakY + 4} text-anchor="end">
          {fmt.money(stats.peak.total, base)}
        </text>
      {/if}
      {#if withLife}<path class="life" d={withLife} />{/if}
      <path class="liquid" d={liquid} />
      {#each data.bars as b, i (b.month)}
        {#if b.liquid}<circle class="pt" cx={x(i)} cy={y(pct(b.liquid))} r="3">
            <title>{fmt.month(b.month, true)}: {fmt.money(b.liquid, base)}</title>
          </circle>{/if}
        {#if b.lowered.length}<text class="low" x={x(i)} y={y(0) - 4} text-anchor="middle">
            ▼
          </text>{/if}
        {#if pinAt.get(b.month) && b.liquid}<line
            class="stem"
            x1={x(i)}
            x2={x(i)}
            y1={pinAt.get(b.month)!.top + 24}
            y2={y(pct(b.liquid))}
          />{/if}
        <!-- Labels counted back from the latest month, so it always has one. -->
        {#if (n - 1 - i) % step === 0}
          <text class="tick" x={x(i)} y={H - 6} text-anchor="middle">
            {fmt.month(b.month)}
          </text>
        {/if}
      {/each}
    </svg>
    {#each data.bars as b (b.month)}
      {@const no = pins.get(b.month)}
      {@const at = pinAt.get(b.month)}
      {#if no && at}
        <button
          type="button"
          class="pin"
          style:left="{at.left}px"
          style:top="{at.top}px"
          title={b.events.map((e) => e.name).join(', ')}
          aria-label={m.pin_label({
            n: no,
            month: fmt.month(b.month, true),
            names: b.events.map((e) => e.name).join(', '),
          })}
          onclick={() => onpin(b.month)}
        >
          {no}
        </button>
      {/if}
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
    margin-bottom: 6px;
  }
  .sw {
    display: inline-block;
    width: 14px;
    height: 0;
    vertical-align: middle;
    margin-right: 6px;
    border-top: 3px solid var(--ink);
  }
  .sw.life {
    border-top: 3px dashed var(--gold);
  }
  .sw.peak {
    border-top: 2px dashed var(--text-3);
  }
  .scroll {
    overflow-x: auto;
  }
  .plot {
    position: relative;
  }
  svg {
    display: block;
    overflow: visible;
  }
  .axis {
    stroke: var(--border-strong);
  }
  .stem {
    stroke: var(--gold);
    stroke-dasharray: 2 3;
  }
  .peak {
    stroke: var(--text-3);
    stroke-dasharray: 4 5;
  }
  .liquid {
    fill: none;
    stroke: var(--ink);
    stroke-width: 2.5;
    stroke-linejoin: round;
  }
  .life {
    fill: none;
    stroke: var(--gold);
    stroke-width: 2;
    stroke-dasharray: 6 4;
  }
  .pt {
    fill: var(--ink);
  }
  .tick {
    font-size: 11px;
    fill: var(--text-2);
  }
  .low {
    font-size: 11px;
    fill: var(--bad-fg);
  }
  .pin {
    position: absolute;
    transform: translateX(-50%);
    width: 24px;
    height: 24px;
    padding: 0;
    border-radius: 50%;
    border: 1.5px solid var(--gold);
    background: var(--warn-bg);
    color: var(--ink);
    font-size: 12px;
    font-weight: 800;
    cursor: pointer;
  }
  /* 44 px touch target around the 24 px pin. */
  .pin::before {
    content: '';
    position: absolute;
    inset: -10px;
  }
  .pin:hover {
    background: var(--gold);
  }
</style>
