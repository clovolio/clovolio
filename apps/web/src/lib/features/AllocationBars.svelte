<script lang="ts">
  /** Allocation by asset class: one stacked bar and a legend, only for classes that hold money. */
  import type { AssetClass } from '@clovolio/core';
  import type { Summary } from '../api/types.ts';
  import { classLabel } from '../labels.ts';
  import { fmt } from '../i18n.ts';
  let { rows, base }: { rows: Summary['allocation']; base: string } = $props();
  const held = $derived(rows.filter((r) => r.pct > 0));
  const summary = $derived(
    held.map((r) => `${classLabel(r.assetClass as AssetClass)} ${r.pct}%`).join(', '),
  );
</script>

<div class="stack" role="img" aria-label={summary}>
  {#each held as r (r.assetClass)}
    <span class="seg {r.assetClass}" style:flex-grow={r.pct}></span>
  {/each}
</div>
<ul class="legend">
  {#each held as r (r.assetClass)}
    <li>
      <span class="sw {r.assetClass}" aria-hidden="true"></span>
      <span class="name">{classLabel(r.assetClass as AssetClass)}</span>
      <span class="num val">{r.pct}% · {fmt.money(r.value, base)}</span>
    </li>
  {/each}
</ul>

<style>
  .stack {
    display: flex;
    gap: 2px;
    height: 14px;
    border-radius: 7px;
    overflow: hidden;
    background: var(--line);
  }
  .seg {
    flex-basis: 0;
    min-width: 4px;
  }
  .legend {
    list-style: none;
    margin: 10px 0 0;
    padding: 0;
    display: flex;
    flex-wrap: wrap;
    gap: 6px 18px;
  }
  li {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
  }
  .sw {
    width: 10px;
    height: 10px;
    border-radius: 3px;
    border: 1px solid var(--border-strong);
  }
  .name {
    font-weight: 600;
  }
  .val {
    color: var(--text-2);
  }
  .cash {
    background: var(--cls-cash-strong);
  }
  .bonds {
    background: var(--cls-bonds-strong);
  }
  .stocks {
    background: var(--cls-stocks-strong);
  }
  .gold {
    background: var(--cls-gold-strong);
  }
  .stable {
    background: var(--cls-stable-strong);
  }
  .crypto {
    background: var(--cls-crypto-strong);
  }
  .receivables {
    background: var(--cls-receivables-strong);
  }
</style>
