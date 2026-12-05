<script lang="ts">
  let {
    label,
    value = $bindable(''),
    type = 'text',
    id = `f-${Math.random().toString(36).slice(2, 9)}`,
    help,
    error,
    autocomplete,
    placeholder,
    required = false,
    inputmode,
  }: {
    label: string;
    value?: string;
    type?: string;
    id?: string;
    help?: string;
    error?: string | null;
    autocomplete?: HTMLInputElement['autocomplete'];
    placeholder?: string;
    required?: boolean;
    inputmode?: 'text' | 'decimal' | 'numeric' | 'email' | 'tel' | 'url' | 'search' | 'none';
  } = $props();
</script>

<div class="fld">
  <label for={id}>{label}</label>
  <input
    {id}
    class="inp"
    {type}
    bind:value
    {autocomplete}
    {placeholder}
    {required}
    {inputmode}
    aria-invalid={error ? 'true' : undefined}
    aria-describedby={error ? `${id}-err` : help ? `${id}-help` : undefined}
  />
  {#if error}<p id="{id}-err" class="err" role="alert">{error}</p>{:else if help}<p
      id="{id}-help"
      class="help"
    >
      {help}
    </p>{/if}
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
  .inp[aria-invalid='true'] {
    border-color: var(--bad);
  }
  p {
    margin: 0;
  }
  .err {
    font-size: 13px;
    color: var(--bad-fg);
  }
</style>
