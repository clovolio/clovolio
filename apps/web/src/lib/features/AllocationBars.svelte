<script lang="ts">
  import type { AssetClass } from '@clovolio/core';
  import ProgressBar from '../ui/ProgressBar.svelte';
  import type { Summary } from '../api/types.ts';
  import { classLabel } from '../labels.ts';
  import { fmt } from '../i18n.ts';
  let { rows, base }: { rows: Summary['allocation']; base: string } = $props();
</script>

<ul class="alloc">
  {#each rows as r (r.assetClass)}
    <li>
      <span class="name">{classLabel(r.assetClass as AssetClass)}</span>
      <span class="bar">
        <ProgressBar
          pct={r.pct}
          thick
          tone={r.assetClass === 'gold' ? 'gold' : 'ink'}
          label={classLabel(r.assetClass as AssetClass)}
        />
      </span>
      <span class="num val">{fmt.money(r.value, base)} · {r.pct}%</span>
    </li>
  {/each}
</ul>

<style>
  .alloc {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    padding: 6px 0;
  }
  .name {
    flex: 0 0 190px;
    font-size: 14px;
    font-weight: 600;
  }
  .bar {
    flex: 1 1 200px;
  }
  .val {
    flex: 0 0 180px;
    font-size: 14px;
    text-align: right;
  }
  @media (max-width: 760px) {
    .name {
      flex: 1 1 60%;
    }
    .bar {
      order: 3;
      flex: 1 1 100%;
    }
    .val {
      flex: 0 0 auto;
    }
  }
</style>
