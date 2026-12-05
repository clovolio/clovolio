<script lang="ts">
  /** Segmented control as a radiogroup with arrow-key support (doc 05 §11). */
  let {
    options,
    value = $bindable(''),
    label,
    onchange,
  }: {
    options: { value: string; label: string }[];
    value?: string;
    label: string;
    onchange?: (v: string) => void;
  } = $props();

  function pick(v: string) {
    value = v;
    onchange?.(v);
  }
  function key(e: KeyboardEvent, i: number) {
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0;
    if (!d) return;
    e.preventDefault();
    const next = options[(i + d + options.length) % options.length]!;
    pick(next.value);
    (
      (e.currentTarget as HTMLElement).parentElement?.children[
        (i + d + options.length) % options.length
      ] as HTMLElement
    )?.focus();
  }
</script>

<div class="seg" role="radiogroup" aria-label={label}>
  {#each options as o, i (o.value)}
    <button
      type="button"
      role="radio"
      aria-checked={value === o.value}
      tabindex={value === o.value ? 0 : -1}
      onclick={() => pick(o.value)}
      onkeydown={(e) => key(e, i)}
    >
      {o.label}
    </button>
  {/each}
</div>

<style>
  .seg {
    display: inline-flex;
    background: var(--tint);
    border-radius: var(--r-input);
    padding: 3px;
    gap: 2px;
    flex-wrap: wrap;
  }
  button {
    border: 0;
    background: transparent;
    border-radius: 6px;
    padding: 7px 14px;
    font-weight: 700;
    font-size: 14px;
    color: var(--text-2);
    min-height: 40px;
    min-width: 44px;
  }
  button[aria-checked='true'] {
    background: var(--surface);
    color: var(--ink);
    box-shadow: var(--shadow-seg);
  }
</style>
