<script lang="ts">
  import { passwordStrength } from '../password.ts';
  import { m } from '../i18n.ts';

  let { value, min }: { value: string; min: number } = $props();
  const s = $derived(passwordStrength(value, min));
  const steps = $derived(s ? { weak: 1, medium: 2, strong: 3 }[s.level] : 0);
  const text = $derived(
    !s
      ? ''
      : s.short
        ? m.pw_weak_short({ min: String(min) })
        : s.level === 'weak'
          ? m.pw_weak()
          : s.level === 'medium'
            ? m.pw_medium()
            : m.pw_strong(),
  );
</script>

<div class="meter {s?.level ?? ''}" aria-live="polite">
  {#if s}
    <div class="bars" aria-hidden="true">
      {#each [1, 2, 3] as i (i)}<span class:on={i <= steps}></span>{/each}
    </div>
    <p>{text}</p>
  {/if}
</div>

<style>
  .meter:empty {
    display: none;
  }
  .meter {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .bars {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 4px;
  }
  .bars span {
    height: 4px;
    border-radius: 2px;
    background: var(--border);
  }
  .weak .on {
    background: var(--bad);
  }
  .medium .on {
    background: var(--gold);
  }
  .strong .on {
    background: var(--ink);
  }
  p {
    margin: 0;
    font-size: 13px;
  }
  .weak p {
    color: var(--bad-fg);
  }
  .medium p {
    color: var(--warn-fg);
  }
  .strong p {
    color: var(--text-2);
  }
</style>
