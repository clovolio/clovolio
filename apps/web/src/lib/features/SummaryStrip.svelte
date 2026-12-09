<script lang="ts">
  /**
   * Month summary at the top of Goals. It leads with the answer (every floor safe, or which one
   * broke), then liquid net worth with its change, how the goals stand, and life events. With
   * hidden amounts (viewers) it shows percentages and counts only. Phones show net worth in the
   * header, so here they keep the answer and the counts.
   */
  import Chip from '../ui/Chip.svelte';
  import type { Summary } from '../api/types.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  let {
    s,
    counts = '',
    headline = '',
    note = '',
    broken = false,
  }: { s: Summary; counts?: string; headline?: string; note?: string; broken?: boolean } = $props();
  const shown = $derived(
    app.shown ?? { code: s.baseCurrency, total: s.total, changeAbs: s.change?.abs ?? null },
  );
  const signed = (v: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, shown.code);
  const changeText = $derived.by(() => {
    const pct = s.change?.pct;
    if (s.masked) return pct ? fmt.pct(pct, true) : null;
    if (!shown.changeAbs) return null;
    const since = s.previousMonth ? ` ${m.vs_month({ month: fmt.month(s.previousMonth) })}` : '';
    return signed(shown.changeAbs) + (pct ? ` (${fmt.pct(pct, true)})` : '') + since;
  });
  const down = $derived((s.change?.abs ?? '').startsWith('-'));
</script>

<section class="sum" aria-label={m.lnw()}>
  <div class="cols">
    {#if headline}
      <div class="answer" class:broken>
        <p class="head">
          <span class="mark" aria-hidden="true">{broken ? '!' : '✓'}</span>{headline}
        </p>
        {#if note}<p class="note">{note}</p>{/if}
      </div>
    {/if}
    <div class="worth">
      <span class="lbl">
        {s.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
      </span>
      <span class="num big">
        {s.masked
          ? m.masked_note()
          : shown.total
            ? fmt.money(shown.total, shown.code)
            : m.no_checkin_yet()}
      </span>
      {#if changeText}<span class="num chg" class:down>{changeText}</span>{/if}
      {#if !s.masked && (app.summary?.inCurrencies.length ?? 0) > 1}
        <div class="alts">
          {#each (app.summary?.inCurrencies ?? []).filter((c) => c.code !== shown.code && c.total) as c (c.code)}
            <Chip><strong>{c.code}</strong> {fmt.money(c.total!, c.code)}</Chip>
          {/each}
        </div>
      {/if}
    </div>
  </div>
  {#if counts || s.lifeEventsCount > 0}
    <p class="foot">
      {counts}{#if counts && s.lifeEventsCount > 0}&nbsp;·{/if}
      {#if s.lifeEventsCount > 0}<a href="/timeline">
          {s.masked
            ? m.life_events_count({ count: String(s.lifeEventsCount) })
            : m.life_invested_line({
                amount: fmt.money(s.lifeEventsTotal, s.baseCurrency),
                count: String(s.lifeEventsCount),
              })}
        </a>{/if}
    </p>
  {/if}
</section>

<style>
  .sum {
    /* Shared with the sidebar card: they morph into each other between pages. */
    view-transition-name: networth;
    background: var(--ink);
    color: var(--on-ink);
    border-radius: var(--r-card);
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .cols {
    display: flex;
    flex-wrap: wrap;
    gap: 14px 28px;
    justify-content: space-between;
  }
  .answer {
    flex: 1 1 260px;
    min-width: 0;
  }
  .head {
    margin: 0;
    font-size: 22px;
    font-weight: 800;
    line-height: 1.25;
    display: flex;
    gap: 10px;
    align-items: center;
  }
  .mark {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    background: var(--gold);
    color: var(--ink);
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 15px;
  }
  .broken .mark {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .note {
    margin: 6px 0 0;
    font-size: 14px;
    opacity: 0.85;
  }
  .worth {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: 6px;
  }
  .answer + .worth {
    align-items: flex-end;
    text-align: right;
  }
  .lbl {
    font-size: 13px;
    opacity: 0.85;
  }
  .big {
    font-size: 30px;
    font-weight: 800;
    line-height: 1.15;
    overflow-wrap: anywhere;
  }
  .chg {
    font-size: 13px;
    font-weight: 700;
    padding: 4px 10px;
    border-radius: 999px;
    background: var(--ok-bg);
    color: var(--ok-fg);
  }
  .chg.down {
    background: var(--bad-bg);
    color: var(--bad-fg);
  }
  .alts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  /* Other display currencies: quiet pills on the dark card. */
  .alts :global(.chip) {
    background: color-mix(in srgb, var(--on-ink) 12%, transparent);
    border-color: transparent;
    color: var(--on-ink);
  }
  .foot {
    margin: 6px 0 0;
    padding-top: 10px;
    border-top: 1px solid color-mix(in srgb, var(--on-ink) 18%, transparent);
    font-size: 14px;
  }
  .foot a {
    color: var(--on-ink);
  }
  /* Phones show net worth and its change in the header: keep the answer, counts and life events. */
  @media (max-width: 760px) {
    .answer + .worth,
    .worth .lbl,
    .worth .big,
    .alts {
      display: none;
    }
    .sum {
      padding: 14px 18px;
    }
    .head {
      font-size: 18px;
    }
    .foot {
      margin: 6px 0 0;
      padding-top: 8px;
    }
  }
</style>
