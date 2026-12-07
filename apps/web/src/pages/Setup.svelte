<script lang="ts">
  import { fiatUnits } from '@clovolio/core';
  import AuthFrame from '../lib/layout/AuthFrame.svelte';
  import Button from '../lib/ui/Button.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import StrengthMeter from '../lib/ui/StrengthMeter.svelte';
  import MatchNote from '../lib/ui/MatchNote.svelte';
  import { matchState } from '../lib/password.ts';
  import SelectField from '../lib/ui/SelectField.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { FiatCode } from '../lib/api/types.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { navigate } from '../lib/router/router.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { getLocale, m } from '../lib/i18n.ts';

  let serverName = $state('');
  let name = $state('');
  let email = $state('');
  let password = $state('');
  let confirm = $state('');
  let baseCurrency = $state('IDR');
  let language = $state(getLocale() === 'id' ? 'id' : 'en');
  let error = $state<string | null>(null);
  let pwError = $state<string | null>(null);
  let confirmError = $state<string | null>(null);
  let serverNameError = $state<string | null>(null);
  let nameError = $state<string | null>(null);
  let emailError = $state<string | null>(null);
  let busy = $state(false);
  // Errors from the last submit give way to the live hints as soon as the fields change.
  $effect(() => {
    void password;
    void confirm;
    pwError = null;
    confirmError = null;
  });
  $effect(() => {
    if (serverName) serverNameError = null;
  });
  $effect(() => {
    if (name) nameError = null;
  });
  $effect(() => {
    if (email) emailError = null;
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    serverNameError = serverName.trim() ? null : m.err_required();
    nameError = name.trim() ? null : m.err_required();
    emailError = email.trim() ? null : m.err_required();
    pwError = password.length < 10 ? m.err_weak_password() : null;
    // A live "do not match" note is already showing unless the confirm field is empty or a prefix.
    confirmError =
      !pwError && confirm !== password && matchState(password, confirm) === null
        ? m.err_password_mismatch()
        : null;
    const firstBad = [
      ['setup-server', serverNameError],
      ['setup-name', nameError],
      ['setup-email', emailError],
      ['setup-password', pwError],
      ['setup-confirm', confirm !== password ? 'x' : null],
    ].find(([, e]) => e)?.[0];
    if (firstBad) {
      error = m.err_validation();
      document.getElementById(firstBad)?.focus();
      return;
    }
    busy = true;
    try {
      const me = await unwrap(
        api.POST('/api/v1/setup', {
          body: {
            serverName,
            name,
            email,
            password,
            baseCurrency: baseCurrency as FiatCode,
            language: language as 'en' | 'id',
          },
        }),
      );
      await app.signedIn(me);
      navigate('/', { replace: true });
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.setup_title()} · Clovolio</title></svelte:head>

<AuthFrame>
  <div>
    <h1 class="t">{m.setup_title()}</h1>
    <p class="s">{m.setup_sub()}</p>
  </div>
  <form onsubmit={submit} novalidate>
    <TextField
      id="setup-server"
      label={m.server_name()}
      placeholder={m.server_name_ph()}
      bind:value={serverName}
      error={serverNameError}
      required
    />
    <TextField
      id="setup-name"
      label={m.your_name()}
      autocomplete="name"
      bind:value={name}
      error={nameError}
      required
    />
    <TextField
      id="setup-email"
      label={m.email()}
      type="email"
      autocomplete="email"
      bind:value={email}
      error={emailError}
      required
    />
    <TextField
      id="setup-password"
      label={m.password()}
      type="password"
      autocomplete="new-password"
      bind:value={password}
      help={password ? undefined : m.password_help()}
      error={pwError}
      required
    >
      {#snippet below()}<StrengthMeter value={password} min={10} />{/snippet}
    </TextField>
    <TextField
      id="setup-confirm"
      label={m.confirm_password()}
      type="password"
      autocomplete="new-password"
      bind:value={confirm}
      error={confirmError}
      required
    >
      {#snippet below()}<MatchNote value={password} {confirm} />{/snippet}
    </TextField>
    <SelectField
      label={m.base_currency()}
      bind:value={baseCurrency}
      help={m.base_currency_help()}
      options={fiatUnits().map((c) => ({ value: c, label: c }))}
    />
    <SelectField
      label={m.language()}
      bind:value={language}
      options={[
        { value: 'en', label: 'English' },
        { value: 'id', label: 'Bahasa Indonesia' },
      ]}
    />
    <InlineError message={error} />
    <Button type="submit" full loading={busy}>{m.setup_submit()}</Button>
  </form>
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
</style>
