<script lang="ts">
  let {
    pct,
    tone = 'progress',
    label,
    thick = false,
  }: {
    pct: number;
    tone?: 'ok' | 'bad' | 'progress' | 'ink' | 'gold';
    label: string;
    thick?: boolean;
  } = $props();
</script>

<div
  class="track"
  class:thick
  role="progressbar"
  aria-valuemin={0}
  aria-valuemax={100}
  aria-valuenow={pct}
  aria-label={label}
>
  <div class="bar {tone}" style:width="{pct}%"></div>
</div>

<style>
  .track {
    height: 8px;
    background: var(--line);
    border-radius: 4px;
    overflow: hidden;
  }
  .thick {
    height: 10px;
    border-radius: 5px;
  }
  .bar {
    height: 100%;
    transform-origin: left;
    animation: fill 800ms var(--ease-fill) both;
  }
  .ok,
  .gold {
    background: var(--gold);
  }
  .bad {
    background: var(--bad);
  }
  .progress {
    background: var(--in-progress);
  }
  .ink {
    background: var(--ink);
  }
  @keyframes fill {
    from {
      transform: scaleX(0);
    }
    to {
      transform: scaleX(1);
    }
  }
</style>
