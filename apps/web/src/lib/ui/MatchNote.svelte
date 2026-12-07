<script lang="ts">
  import { matchState } from '../password.ts';
  import { m } from '../i18n.ts';

  let {
    value,
    confirm,
    kind = 'password',
  }: { value: string; confirm: string; kind?: 'password' | 'passphrase' } = $props();
  const state = $derived(matchState(value, confirm));
  const text = $derived(
    state === 'match'
      ? kind === 'password'
        ? m.pw_match()
        : m.passphrase_match()
      : kind === 'password'
        ? m.err_password_mismatch()
        : m.err_passphrase_mismatch(),
  );
</script>

<p class="note {state ?? ''}" aria-live="polite">
  {#if state}<span aria-hidden="true">{state === 'match' ? '✓' : '✕'}</span> {text}{/if}
</p>

<style>
  .note {
    margin: 0;
    font-size: 13px;
  }
  .note:empty {
    display: none;
  }
  .match {
    color: var(--text-2);
  }
  .mismatch {
    color: var(--bad-fg);
  }
</style>
