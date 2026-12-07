<script lang="ts">
  /**
   * One bordered group: currency segment (fixed code or select) + right-aligned tabular amount.
   * The amount is grouped as you type ("1,500,000.5"; "1.500.000,5" in Indonesian) and accepts
   * only digits and the language's decimal mark.
   */
  import { groupTyping } from '@clovolio/core';
  import { locale } from '../i18n.ts';
  let {
    id,
    value = $bindable(),
    unit,
    currency = $bindable(),
    currencies,
    currencyLabel = 'Currency',
    invalid = false,
    compact = false,
    describedby,
    oninput,
    onblur,
  }: {
    id: string;
    value?: string | undefined;
    unit?: string;
    currency?: string | undefined;
    currencies?: string[];
    currencyLabel?: string;
    invalid?: boolean;
    compact?: boolean;
    describedby?: string;
    oninput?: () => void;
    onblur?: () => void;
  } = $props();

  let prev = { text: '', caret: 0 };
  function remember(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    prev = { text: el.value, caret: el.selectionStart ?? el.value.length };
  }
  function typed(e: Event) {
    const el = e.currentTarget as HTMLInputElement;
    const r = groupTyping(el.value, el.selectionStart ?? el.value.length, locale(), prev);
    if (el.value !== r.text) el.value = r.text;
    if (document.activeElement === el) el.setSelectionRange(r.caret, r.caret);
    prev = r;
    value = r.text;
    oninput?.();
  }
  // Values set from code (a saved amount, a suggestion) get the same grouping.
  $effect(() => {
    if (!value) return;
    const grouped = groupTyping(value, value.length, locale()).text;
    if (grouped !== value) value = grouped;
  });
</script>

<div class="money" class:invalid class:compact>
  {#if currencies}
    <select aria-label={currencyLabel} bind:value={currency}>
      {#each currencies as c (c)}<option value={c}>{c}</option>{/each}
    </select>
  {:else}
    <span class="code">{unit}</span>
  {/if}
  <input
    {id}
    inputmode="decimal"
    autocomplete="off"
    {value}
    onbeforeinput={remember}
    oninput={typed}
    {onblur}
    aria-invalid={invalid ? 'true' : undefined}
    aria-describedby={describedby}
  />
</div>

<style>
  .money {
    display: flex;
    align-items: stretch;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-money);
    background: var(--surface);
    min-height: 52px;
    overflow: hidden;
    transition:
      border-color var(--t-hover),
      box-shadow var(--t-hover);
  }
  .compact {
    min-height: 46px;
  }
  .money:focus-within {
    border-color: var(--gold-deep);
    box-shadow: 0 0 0 3px var(--gold-ring);
  }
  .invalid {
    border-color: var(--bad);
  }
  select,
  .code {
    border: 0;
    border-right: 1px solid var(--line);
    background: var(--surface-2);
    font-weight: 700;
    font-size: 14px;
    color: var(--ink);
  }
  select {
    padding: 0 10px;
    outline: none;
  }
  .code {
    display: flex;
    align-items: center;
    padding: 0 14px;
    white-space: nowrap;
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    padding: 10px 14px;
    font-size: 18px;
    font-weight: 600;
    text-align: right;
    font-variant-numeric: tabular-nums;
    background: transparent;
    outline: none;
  }
  .compact input {
    font-size: 16px;
  }
  select:focus-visible {
    outline: 2px solid var(--gold-deep);
    outline-offset: -2px;
  }
</style>
