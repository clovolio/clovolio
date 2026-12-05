<script lang="ts">
  import Chip from '../ui/Chip.svelte';
  import type { Summary } from '../api/types.ts';
  import { fmt, m } from '../i18n.ts';
  let { s }: { s: Summary } = $props();
  const signed = (v: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, s.baseCurrency);
</script>

<div class="strip">
  <div class="cell hero">
    <span class="lbl">
      {s.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
    </span>
    <p class="num big">{s.total ? fmt.money(s.total, s.baseCurrency) : m.no_checkin_yet()}</p>
  </div>
  <div class="cell">
    <span class="lbl">{m.change_vs_last()}</span>
    <p class="num big">{s.change ? signed(s.change.abs) : '—'}</p>
    <div class="chip">
      {#if s.change?.pct}
        <Chip tone={s.change.pct.startsWith('-') ? 'bad' : 'ok'}>
          {fmt.pct(s.change.pct, true)}
        </Chip>
      {:else}
        <Chip>{m.no_previous_month()}</Chip>
      {/if}
    </div>
  </div>
  <div class="cell">
    <span class="lbl">{m.invested_in_life()}</span>
    <p class="num big">{fmt.money(s.lifeEventsTotal, s.baseCurrency)}</p>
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
