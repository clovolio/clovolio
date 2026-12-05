<script lang="ts">
  import Kawung from '../ui/Kawung.svelte';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  let { variant = 'side' }: { variant?: 'side' | 'mobile' } = $props();
  const s = $derived(app.summary);
</script>

<div class="nw {variant}">
  <Kawung size={120} class="nw-motif" />
  <span class="lbl">
    {s?.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
  </span>
  {#if s?.total}
    <strong class="num total">{fmt.money(s.total, s.baseCurrency)}</strong>
    {#if s.change}<span class="num alt">
        {m.vs_last_month({
          change:
            (s.change.abs.startsWith('-') ? '' : '+') + fmt.money(s.change.abs, s.baseCurrency),
        })}
      </span>{/if}
  {:else}
    <strong class="total none">{m.no_checkin_yet()}</strong>
  {/if}
</div>

<style>
  .nw {
    position: relative;
    overflow: hidden;
    background: var(--ink);
    color: var(--on-ink);
    border-radius: 12px;
    padding: 14px 16px;
  }
  .nw :global(.nw-motif) {
    position: absolute;
    right: -34px;
    top: -30px;
    opacity: 0.22;
  }
  .nw :global(.nw-motif g) {
    stroke: var(--gold);
    stroke-width: 4;
  }
  .lbl {
    position: relative;
    font-size: 12px;
    color: var(--on-ink-2);
  }
  .total {
    position: relative;
    display: block;
    font-size: 22px;
    margin-top: 2px;
  }
  .mobile .total {
    font-size: 28px;
    line-height: 1.15;
  }
  .none {
    font-size: 16px;
  }
  .alt {
    position: relative;
    display: block;
    font-size: 12px;
    color: var(--on-ink-accent);
    margin-top: 2px;
  }
</style>
