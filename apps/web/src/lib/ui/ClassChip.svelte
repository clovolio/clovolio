<script lang="ts">
  import type { AssetClass } from '@clovolio/core';
  import { classLabel } from '../labels.ts';
  let { cls }: { cls: AssetClass } = $props();
</script>

<span class="cls {cls}">{classLabel(cls)}</span>

<style>
  .cls {
    display: inline-block;
    font-size: 12px;
    font-weight: 600;
    padding: 2px 9px;
    border-radius: var(--r-pill);
    white-space: nowrap;
    color: var(--ink);
  }
  .cash {
    background: var(--cls-cash);
  }
  .bonds {
    background: var(--cls-bonds);
  }
  .stocks {
    background: var(--cls-stocks);
  }
  .gold {
    background: var(--cls-gold);
  }
  .stable {
    background: var(--cls-stable);
  }
  .crypto {
    background: var(--cls-crypto);
  }
  .receivables {
    background: var(--cls-receivables);
  }
</style>
