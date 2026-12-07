<script lang="ts">
  import { fiatUnits } from '@clovolio/core';
  import AuthFrame from '../lib/layout/AuthFrame.svelte';
  import Button from '../lib/ui/Button.svelte';
  import TextField from '../lib/ui/TextField.svelte';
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
  let busy = $state(false);

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    pwError = password.length < 10 ? m.err_weak_password() : null;
    confirmError = !pwError && confirm !== password ? m.err_password_mismatch() : null;
    if (pwError || confirmError || !serverName.trim() || !name.trim() || !email.trim()) {
      error = m.err_validation();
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
      label={m.server_name()}
      placeholder={m.server_name_ph()}
      bind:value={serverName}
      required
    />
    <TextField label={m.your_name()} autocomplete="name" bind:value={name} required />
    <TextField label={m.email()} type="email" autocomplete="email" bind:value={email} required />
    <TextField
      label={m.password()}
      type="password"
      autocomplete="new-password"
      bind:value={password}
      help={m.password_help()}
      error={pwError}
      required
    />
    <TextField
      label={m.confirm_password()}
      type="password"
      autocomplete="new-password"
      bind:value={confirm}
      error={confirmError}
      required
    />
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
