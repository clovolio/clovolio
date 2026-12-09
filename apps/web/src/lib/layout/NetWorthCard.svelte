<script lang="ts">
  import Mark from '../ui/Mark.svelte';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';
  let { variant = 'side' }: { variant?: 'side' | 'mobile' } = $props();
  const s = $derived(app.summary);
  const shown = $derived(app.shown);
  const signed = (v: string, code: string) => (v.startsWith('-') ? '' : '+') + fmt.money(v, code);
  // Desktop sidebar: the total in the other display currencies ("≈ $9,750 · ≈ S$12,668").
  const alts = $derived(
    (s?.inCurrencies ?? [])
      .filter((c) => c.code !== shown?.code && c.total)
      .map((c) => `≈ ${fmt.money(c.total!, c.code)}`)
      .join(' · '),
  );
</script>

<div class="nw {variant}">
  <Mark size={120} class="nw-motif" />
  <span class="lbl">
    {s?.latestMonth ? m.lnw_month({ month: fmt.month(s.latestMonth) }) : m.lnw()}
  </span>
  {#if s?.masked}
    <strong class="total none">{m.masked_note()}</strong>
    {#if s.change?.pct}<span class="num alt">
        {m.vs_last_month({ change: fmt.pct(s.change.pct, true) })}
      </span>{/if}
  {:else if shown?.total}
    <strong class="num total">{fmt.money(shown.total, shown.code)}</strong>
    {#if variant === 'side' && alts}<span class="num alt">{alts}</span>
    {:else if shown.changeAbs}<span class="num alt">
        {m.vs_last_month({ change: signed(shown.changeAbs, shown.code) })}
      </span>{/if}
  {:else}
    <strong class="total none">{m.no_checkin_yet()}</strong>
  {/if}
</div>

<style>
  /* Shared with the Goals summary: they morph into each other between pages. */
  .nw.side {
    view-transition-name: networth;
  }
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
  .nw :global(.nw-motif path) {
    stroke: var(--gold);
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
