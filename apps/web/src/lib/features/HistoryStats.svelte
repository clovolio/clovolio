<script lang="ts">
  /**
   * Headline figures above the timeline: latest total, change against last month and a year ago,
   * the all-time peak and how far the latest month is from it. With amounts hidden (masked) the
   * changes show as percentages only.
   */
  import { historyStats } from '@clovolio/core';
  import type { Timeline } from '../api/types.ts';
  import { fmt, m } from '../i18n.ts';

  let { data }: { data: Timeline } = $props();
  const s = $derived(historyStats(data.bars.map((b) => ({ month: b.month, total: b.liquid }))));
  const base = $derived(data.baseCurrency);

  type Change = { abs: string; pct: string | null } | null;
  const down = (c: Change) => !!c && c.abs.startsWith('-');
  /** Amount change; with amounts hidden, the percentage instead. */
  function changeText(c: Change): string {
    if (!c) return '—';
    const pct = c.pct === null ? '' : fmt.pct(c.pct, true);
    if (data.masked) return pct || '—';
    return (down(c) ? '' : '+') + fmt.money(c.abs, base);
  }
</script>

{#if s}
  <dl class="stats" aria-label={m.stats_label()}>
    <div>
      <dt>{m.stat_now({ month: fmt.month(s.latest.month) })}</dt>
      <dd class="num">{fmt.money(s.latest.total, base)}</dd>
    </div>
    <div>
      <dt>{m.stat_vs_previous()}</dt>
      <dd
        class="num"
        class:up={s.vsPrevious && !down(s.vsPrevious)}
        class:down={down(s.vsPrevious)}
      >
        {changeText(s.vsPrevious)}
        {#if !data.masked && s.vsPrevious?.pct}<span class="pct">
            {fmt.pct(s.vsPrevious.pct, true)}
          </span>{/if}
      </dd>
    </div>
    <div>
      <dt>{m.stat_vs_year()}</dt>
      <dd class="num" class:up={s.vsYearAgo && !down(s.vsYearAgo)} class:down={down(s.vsYearAgo)}>
        {changeText(s.vsYearAgo)}
        {#if !data.masked && s.vsYearAgo?.pct}<span class="pct">
            {fmt.pct(s.vsYearAgo.pct, true)}
          </span>{/if}
      </dd>
    </div>
    <div>
      <dt>{m.stat_peak({ month: fmt.month(s.peak.month) })}</dt>
      <dd class="num">{fmt.money(s.peak.total, base)}</dd>
    </div>
    <div>
      <dt>{m.stat_from_peak()}</dt>
      <dd class="num" class:down={down(s.fromPeak)}>
        {down(s.fromPeak) && s.fromPeak?.pct ? fmt.pct(s.fromPeak.pct) : m.stat_at_peak()}
      </dd>
    </div>
  </dl>
{/if}

<style>
  .stats {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(118px, 1fr));
    gap: 10px;
    margin: 0;
  }
  .stats > div {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 12px;
    padding: 12px 14px;
    min-width: 0;
  }
  dt {
    font-size: 12px;
    color: var(--text-2);
  }
  dd {
    margin: 4px 0 0;
    font-size: 18px;
    font-weight: 800;
    overflow-wrap: anywhere;
  }
  .pct {
    display: block;
    font-size: 12px;
    font-weight: 700;
  }
  .up {
    color: var(--ok-fg);
  }
  .down {
    color: var(--bad-fg);
  }
</style>
