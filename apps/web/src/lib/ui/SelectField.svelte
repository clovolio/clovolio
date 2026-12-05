<script lang="ts">
  let {
    label,
    value = $bindable(''),
    options,
    id = `s-${Math.random().toString(36).slice(2, 9)}`,
    help,
    onchange,
  }: {
    label: string;
    value?: string;
    options: { value: string; label: string }[];
    id?: string;
    help?: string;
    onchange?: (v: string) => void;
  } = $props();
</script>

<div class="fld">
  <label for={id}>{label}</label>
  <select
    {id}
    class="inp"
    bind:value
    onchange={() => onchange?.(value)}
    aria-describedby={help ? `${id}-help` : undefined}
  >
    {#each options as o (o.value)}<option value={o.value}>{o.label}</option>{/each}
  </select>
  {#if help}<p id="{id}-help" class="help">{help}</p>{/if}
</div>

<style>
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  label {
    font-weight: 600;
    font-size: 14px;
  }
  .inp {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  p {
    margin: 0;
  }
</style>
