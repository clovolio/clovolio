<script lang="ts">
  import type { Snippet } from 'svelte';
  import { m } from '../i18n.ts';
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
    below,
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
    /** Live status under the field (e.g. password strength). */
    below?: Snippet;
  } = $props();
  // Password fields get a show / hide button.
  let reveal = $state(false);
  const isPassword = $derived(type === 'password');
</script>

<div class="fld">
  <label for={id}>{label}</label>
  <div class="box">
    <input
      {id}
      class="inp"
      class:withbtn={isPassword}
      type={isPassword && reveal ? 'text' : type}
      bind:value
      {autocomplete}
      {placeholder}
      {required}
      {inputmode}
      aria-invalid={error ? 'true' : undefined}
      aria-describedby={error ? `${id}-err` : help ? `${id}-help` : undefined}
    />
    {#if isPassword}<button
        type="button"
        class="reveal"
        aria-controls={id}
        aria-pressed={reveal}
        aria-label={reveal ? m.hide_password() : m.show_password()}
        onclick={() => (reveal = !reveal)}
      >
        {reveal ? m.hide() : m.show()}
      </button>{/if}
  </div>
  {#if error}<p id="{id}-err" class="err" role="alert">{error}</p>{:else if help}<p
      id="{id}-help"
      class="help"
    >
      {help}
    </p>{/if}
  {@render below?.()}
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
  .box {
    position: relative;
  }
  .inp.withbtn {
    padding-right: 96px;
  }
  .reveal {
    position: absolute;
    right: 4px;
    top: 50%;
    transform: translateY(-50%);
    min-height: 40px;
    min-width: 44px;
    padding: 0 10px;
    border: 0;
    border-radius: 6px;
    background: none;
    color: var(--ink);
    font-size: 13px;
    font-weight: 700;
  }
  .reveal:hover {
    background: var(--surface-2);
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
