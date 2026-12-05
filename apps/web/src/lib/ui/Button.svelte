<script lang="ts">
  import type { Snippet } from 'svelte';
  type Variant = 'primary' | 'ghost' | 'danger' | 'link';
  let {
    variant = 'primary',
    type = 'button',
    href,
    loading = false,
    disabled = false,
    full = false,
    onclick,
    children,
    ...rest
  }: {
    variant?: Variant;
    type?: 'button' | 'submit';
    href?: string;
    loading?: boolean;
    disabled?: boolean;
    full?: boolean;
    onclick?: (e: MouseEvent) => void;
    children: Snippet;
    [k: string]: unknown;
  } = $props();
</script>

{#if href}
  <a {href} class="btn {variant}" class:full {...rest}>{@render children()}</a>
{:else}
  <button
    {type}
    class="btn {variant}"
    class:full
    class:loading
    disabled={disabled || loading}
    aria-busy={loading}
    {onclick}
    {...rest}
  >
    <span class="label">{@render children()}</span>
    {#if loading}<span class="spinner" aria-hidden="true"></span>{/if}
  </button>
{/if}

<style>
  .btn {
    position: relative;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    border-radius: var(--r-input);
    padding: 12px 18px;
    font-weight: 700;
    font-size: 15px;
    min-height: 44px;
    text-decoration: none;
    border: 0;
    transition:
      background var(--t-hover),
      border-color var(--t-hover),
      transform var(--t-hover);
  }
  .btn:active:not(:disabled) {
    transform: translateY(1px);
  }
  .full {
    width: 100%;
  }
  .primary {
    background: var(--ink);
    color: var(--on-ink);
  }
  .primary:hover:not(:disabled) {
    background: var(--ink-deep);
  }
  .ghost {
    background: var(--surface);
    color: var(--ink);
    border: 1px solid var(--border-strong);
  }
  .ghost:hover:not(:disabled) {
    border-color: var(--ink);
  }
  .danger {
    background: var(--bad);
    color: var(--on-ink);
  }
  .link {
    background: none;
    color: var(--ink);
    text-decoration: underline;
    padding: 6px 0;
    min-height: 40px;
    font-weight: 600;
    font-size: 14px;
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: not-allowed;
  }
  .loading {
    opacity: 1 !important;
  }
  .loading .label {
    visibility: hidden;
  }
  .spinner {
    position: absolute;
    width: 18px;
    height: 18px;
    border-radius: 50%;
    border: 2px solid currentColor;
    border-right-color: transparent;
    animation: spin 0.8s linear infinite;
  }
  @keyframes spin {
    to {
      transform: rotate(360deg);
    }
  }
</style>
