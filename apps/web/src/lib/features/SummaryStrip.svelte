<script lang="ts">
  /**
   * Month summary at the top of Goals: liquid net worth, change, how the goals stand, and life
   * events when there are any. With hidden amounts (viewers) it shows percentages and counts only.
   */
  import Chip from '../ui/Chip.svelte';
  import type { Summary } from '../api/types.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  let { s, counts = '' }: { s: Summary; counts?: string } = $props();
  const shown = $derived(
    app.shown ?? { code: s.baseCurrency, total: s.total, changeAbs: s.change?.abs ?? null },
  );
  const signed = (v: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, shown.code);
  const changeText = $derived.by(() => {
    const pct = s.change?.pct;
    if (s.masked) return pct ? fmt.pct(pct, true) : null;
    if (!shown.changeAbs) return null;
    const since = s.previousMonth ? ` · ${fmt.month(s.previousMonth)}` : '';
    return signed(shown.changeAbs) + (pct ? ` (${fmt.pct(pct, true)})` : '') + since;
  });
  const down = $derived((s.change?.abs ?? '').startsWith('-'));
</script>

<section class="sum" aria-label={m.lnw()}>
  <span class="lbl">
    {s.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
  </span>
  <div class="row">
    <span class="num big">
      {s.masked
        ? m.masked_note()
        : shown.total
          ? fmt.money(shown.total, shown.code)
          : m.no_checkin_yet()}
    </span>
    {#if changeText}<span class="num chg" class:down>{changeText}</span>{/if}
  </div>
  {#if !s.masked && (app.summary?.inCurrencies.length ?? 0) > 1}
    <div class="alts">
      {#each (app.summary?.inCurrencies ?? []).filter((c) => c.code !== shown.code && c.total) as c (c.code)}
        <Chip><strong>{c.code}</strong> {fmt.money(c.total!, c.code)}</Chip>
      {/each}
    </div>
  {/if}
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
    background: var(--ink);
    color: var(--on-ink);
    border-radius: var(--r-card);
    padding: 18px 22px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lbl {
    font-size: 13px;
    opacity: 0.85;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 14px;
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
  /* Phones already show net worth in the header; keep the change, counts and life events. */
  @media (max-width: 760px) {
    .lbl,
    .big,
    .alts {
      display: none;
    }
    .sum {
      padding: 14px 18px;
    }
    .row:not(:has(.chg)) {
      display: none;
    }
    .foot {
      margin: 0;
      padding-top: 0;
      border-top: 0;
    }
  }
</style>
