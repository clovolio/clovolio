<script lang="ts">
  import AuthFrame from '../lib/layout/AuthFrame.svelte';
  import Button from '../lib/ui/Button.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Note from '../lib/ui/Note.svelte';
  import Slot from '../lib/Slot.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { navigate, router } from '../lib/router/router.svelte.ts';
  import { safeNext } from '../lib/router/match.ts';
  import { errorText } from '../lib/labels.ts';
  import { m } from '../lib/i18n.ts';

  let email = $state('');
  let password = $state('');
  let remember = $state(false);
  let error = $state<string | null>(null);
  let showForgot = $state(false);
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    busy = true;
    try {
      const me = await unwrap(
        api.POST('/api/v1/auth/login', { body: { email, password, remember } }),
      );
      await app.signedIn(me);
      navigate(safeNext(router.query.get('next')), { replace: true });
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.log_in()} · Clovolio</title></svelte:head>

<AuthFrame>
  <div>
    <h1 class="t">{m.login_title()}</h1>
    <p class="s">{m.login_sub()}</p>
  </div>
  <form onsubmit={submit} novalidate>
    <TextField label={m.email()} type="email" autocomplete="email" bind:value={email} required />
    <div class="pw">
      <TextField
        label={m.password()}
        type="password"
        autocomplete="current-password"
        bind:value={password}
        required
      />
      <button
        type="button"
        class="forgot"
        aria-expanded={showForgot}
        onclick={() => (showForgot = !showForgot)}
      >
        {m.forgot_password()}
      </button>
    </div>
    <label class="check">
      <input type="checkbox" bind:checked={remember} /> <span>{m.remember_me()}</span>
    </label>
    <InlineError message={error} />
    {#if showForgot}<Note>{m.forgot_msg()}</Note>{/if}
    <Button type="submit" full loading={busy}>{m.log_in()}</Button>
  </form>
  <p class="help foot">{m.login_foot()}</p>
  {#snippet foot()}
    {app.config?.serverName ?? ''}
    <Slot name="login.footer" />
  {/snippet}
</AuthFrame>

<style>
  .t {
    font-size: 26px;
  }
  .s {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--text-2);
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .pw {
    position: relative;
  }
  .forgot {
    position: absolute;
    right: 0;
    top: -14px;
    background: none;
    border: 0;
    padding: 6px 0;
    min-height: 44px;
    font-size: 13px;
    font-weight: 600;
    color: var(--ink);
    text-decoration: underline;
  }
  .check {
    display: flex;
    gap: 10px;
    align-items: center;
    font-size: 14px;
    min-height: 44px;
  }
  .check input {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--ink);
  }
  .foot {
    margin: 0;
    text-align: center;
  }
</style>
