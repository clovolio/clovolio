<script lang="ts">
  /**
   * File input that looks like our ghost button and names the file in the app's language. The real
   * input sits on top (transparent), so clicks, keyboard, drag and drop and the field label work as
   * before; the browser's own "Choose File / No file chosen" text never shows.
   */
  import { m } from '../i18n.ts';

  let {
    id,
    accept,
    input = $bindable(),
    onchange,
  }: {
    id: string;
    accept?: string;
    input?: HTMLInputElement;
    onchange?: (e: Event & { currentTarget: HTMLInputElement }) => void;
  } = $props();

  let name = $state('');
  function changed(e: Event & { currentTarget: HTMLInputElement }) {
    name = e.currentTarget.files?.[0]?.name ?? '';
    onchange?.(e);
  }
</script>

<div class="picker">
  <span class="btn" aria-hidden="true">{m.choose_file()}</span>
  <span class="name" class:empty={!name} aria-hidden="true">{name || m.no_file()}</span>
  <input {id} type="file" {accept} bind:this={input} onchange={changed} />
</div>

<style>
  .picker {
    position: relative;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    min-width: 0;
  }
  .btn {
    flex: none;
    display: inline-flex;
    align-items: center;
    min-height: 44px;
    padding: 0 18px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    background: var(--surface);
    color: var(--ink);
    font-weight: 700;
    font-size: 15px;
    transition: border-color var(--t-hover);
  }
  .name {
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: 14px;
    color: var(--ink);
  }
  .name.empty {
    color: var(--text-3);
  }
  input {
    position: absolute;
    inset: 0;
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .picker:hover .btn {
    border-color: var(--ink);
  }
  input:focus-visible {
    outline: none;
  }
  .picker:has(input:focus-visible) .btn {
    outline: 2px solid var(--gold-deep);
    outline-offset: 2px;
  }
</style>
