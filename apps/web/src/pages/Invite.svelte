<script lang="ts">
  import AuthFrame from '../lib/layout/AuthFrame.svelte';
  import Button from '../lib/ui/Button.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import StrengthMeter from '../lib/ui/StrengthMeter.svelte';
  import MatchNote from '../lib/ui/MatchNote.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { navigate } from '../lib/router/router.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { getLocale, m, setLocale } from '../lib/i18n.ts';

  let { params }: { params: Record<string, string> } = $props();
  const token = $derived(params.token ?? '');

  type Info = { email: string; role: 'owner' | 'viewer'; serverName: string };
  let info = $state<Info | null>(null);
  let invalid = $state(false);
  let name = $state('');
  let password = $state('');
  let confirm = $state('');
  let language = $state(getLocale() === 'id' ? 'id' : 'en');
  let error = $state<string | null>(null);
  let busy = $state(false);

  $effect(() => {
    const tk = token;
    void unwrap(api.GET('/api/v1/invites/{token}', { params: { path: { token: tk } } })).then(
      (i) => (info = i),
      () => (invalid = true),
    );
  });

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    if (!name.trim()) {
      error = m.err_required();
      return;
    }
    if (password.length < 10) {
      error = m.err_weak_password();
      return;
    }
    if (confirm !== password) {
      error = m.err_password_mismatch();
      return;
    }
    busy = true;
    try {
      const lang = language as 'en' | 'id';
      const me = await unwrap(
        api.POST('/api/v1/invites/{token}/accept', {
          params: { path: { token } },
          body: { name: name.trim(), password, language: lang },
        }),
      );
      setLocale(lang);
      await app.signedIn(me);
      navigate('/', { replace: true });
    } catch (err) {
      error = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.invite_send()} · Clovolio</title></svelte:head>

<AuthFrame>
  {#if invalid}
    <div>
      <h1 class="t">{m.invite_invalid_title()}</h1>
      <p class="s">{m.invite_invalid_text()}</p>
    </div>
    <Button href="/login" full>{m.go_login()}</Button>
  {:else if !info}
    <Skeleton h={200} r={12} />
  {:else}
    <div>
      <h1 class="t">{m.invite_title({ server: info.serverName })}</h1>
      <p class="s">
        {info.role === 'owner'
          ? m.invite_sub_owner({ email: info.email })
          : m.invite_sub_viewer({ email: info.email })}
      </p>
    </div>
    <form onsubmit={submit} novalidate>
      <TextField label={m.your_name()} autocomplete="name" bind:value={name} required />
      <TextField
        label={m.password()}
        type="password"
        autocomplete="new-password"
        help={password ? undefined : m.password_help()}
        bind:value={password}
        required
      >
        {#snippet below()}<StrengthMeter value={password} min={10} />{/snippet}
      </TextField>
      <TextField
        label={m.confirm_password()}
        type="password"
        autocomplete="new-password"
        bind:value={confirm}
        required
      >
        {#snippet below()}<MatchNote value={password} {confirm} />{/snippet}
      </TextField>
      <div class="lang">
        <span class="lbl">{m.language()}</span>
        <Segmented
          label={m.language()}
          bind:value={language}
          options={[
            { value: 'en', label: 'English' },
            { value: 'id', label: 'Bahasa Indonesia' },
          ]}
        />
      </div>
      <InlineError message={error} />
      <Button type="submit" full loading={busy}>{m.setup_submit()}</Button>
    </form>
  {/if}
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
  .lang {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .lbl {
    font-weight: 600;
    font-size: 14px;
  }
</style>
