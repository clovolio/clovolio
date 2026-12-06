<script lang="ts">
  import Chip from '../ui/Chip.svelte';
  import type { Summary } from '../api/types.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  let { s }: { s: Summary } = $props();
  const shown = $derived(
    app.shown ?? { code: s.baseCurrency, total: s.total, changeAbs: s.change?.abs ?? null },
  );
  const signed = (v: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, shown.code);
</script>

<div class="strip">
  <div class="cell hero">
    <span class="lbl">
      {s.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
    </span>
    <p class="num big">
      {s.masked
        ? m.masked_note()
        : shown.total
          ? fmt.money(shown.total, shown.code)
          : m.no_checkin_yet()}
    </p>
    {#if (app.summary?.inCurrencies.length ?? 0) > 1}
      <div class="alts">
        {#each (app.summary?.inCurrencies ?? []).filter((c) => c.code !== shown.code && c.total) as c (c.code)}
          <Chip><strong>{c.code}</strong> {fmt.money(c.total!, c.code)}</Chip>
        {/each}
      </div>
    {/if}
  </div>
  <div class="cell">
    <span class="lbl">{m.change_vs_last()}</span>
    <p class="num big">
      {s.masked && s.change?.pct
        ? fmt.pct(s.change.pct, true)
        : shown.changeAbs
          ? signed(shown.changeAbs)
          : '—'}
    </p>
    <div class="chip">
      {#if s.change?.pct}
        <Chip tone={s.change.pct.startsWith('-') ? 'bad' : 'ok'}>
          {s.previousMonth
            ? m.change_since({
                pct: fmt.pct(s.change.pct, true),
                month: fmt.month(s.previousMonth),
              })
            : fmt.pct(s.change.pct, true)}
        </Chip>
      {:else}
        <Chip>{m.no_previous_month()}</Chip>
      {/if}
    </div>
  </div>
  <div class="cell">
    <span class="lbl">{m.invested_in_life()}</span>
    <p class="num big">{s.masked ? '—' : fmt.money(s.lifeEventsTotal, s.baseCurrency)}</p>
    <div class="chip"><Chip>{m.life_events_count({ count: String(s.lifeEventsCount) })}</Chip></div>
  </div>
</div>

<style>
  .strip {
    display: grid;
    grid-template-columns: minmax(0, 1.6fr) minmax(0, 1fr) minmax(0, 1fr);
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    overflow: hidden;
  }
  .cell {
    padding: 18px 20px;
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
    border-left: 1px solid var(--line);
  }
  .hero {
    border-left: 0;
  }
  .lbl {
    font-size: 13px;
    color: var(--text-2);
  }
  .big {
    margin: 0;
    font-size: 26px;
    font-weight: 800;
    line-height: 1.2;
    overflow-wrap: anywhere;
  }
  .alts {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: auto;
    padding-top: 6px;
  }
  .chip {
    margin-top: auto;
    padding-top: 6px;
  }
  @media (max-width: 760px) {
    .strip {
      grid-template-columns: 1fr 1fr;
    }
    .hero {
      display: none;
    }
    .cell {
      padding: 14px 16px;
    }
    .cell:nth-child(2) {
      border-left: 0;
    }
    .big {
      font-size: 20px;
    }
  }
</style>
