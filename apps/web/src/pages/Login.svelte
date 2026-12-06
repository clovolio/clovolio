<script lang="ts">
  import AuthFrame from '../lib/layout/AuthFrame.svelte';
  import Button from '../lib/ui/Button.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Note from '../lib/ui/Note.svelte';
  import Slot from '../lib/Slot.svelte';
  import { ApiError, api, unwrap } from '../lib/api/client.ts';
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
  // Two-step login: the server returns a ticket instead of a session.
  let ticket = $state<string | null>(null);
  let code = $state('');

  async function done(me: Parameters<typeof app.signedIn>[0]) {
    await app.signedIn(me);
    navigate(safeNext(router.query.get('next')), { replace: true });
  }

  async function submitCode(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    busy = true;
    try {
      await done(await unwrap(api.POST('/api/v1/auth/totp', { body: { ticket: ticket!, code } })));
    } catch (err) {
      error = errorText(err);
      if (err instanceof ApiError && err.code === 'login_expired') {
        ticket = null;
        code = '';
      }
    } finally {
      busy = false;
    }
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    busy = true;
    try {
      const res = await unwrap(
        api.POST('/api/v1/auth/login', { body: { email, password, remember } }),
      );
      if ('totpRequired' in res) {
        ticket = res.ticket;
        password = '';
      } else await done(res);
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.log_in()} · Clovolio</title></svelte:head>

<AuthFrame>
  {#if ticket}
    <div>
      <h1 class="t">{m.totp_step_title()}</h1>
      <p class="s">{m.totp_step_sub()}</p>
    </div>
    <form onsubmit={submitCode} novalidate>
      <TextField
        label={m.totp_code()}
        autocomplete="one-time-code"
        inputmode="numeric"
        bind:value={code}
        required
      />
      <InlineError message={error} />
      <Button type="submit" full loading={busy}>{m.totp_verify()}</Button>
      <Button variant="link" onclick={() => ((ticket = null), (error = null))}>
        {m.totp_back()}
      </Button>
    </form>
  {:else}
    <div>
      <h1 class="t">{m.login_title()}</h1>
      <p class="s">{m.login_sub_server({ host: location.host })}</p>
    </div>
    <form onsubmit={submit} novalidate>
      <TextField
        label={m.email()}
        type="email"
        autocomplete="email"
        placeholder="you@example.com"
        bind:value={email}
        required
      />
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
  {/if}
  {#snippet foot()}
    {m.login_edition({ version: app.config?.version ?? '' })}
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
