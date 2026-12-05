<script lang="ts">
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Note from '../lib/ui/Note.svelte';
  import Slot from '../lib/Slot.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { getLocale, m, setLocale } from '../lib/i18n.ts';

  let lang = $state(getLocale());
  let langError = $state<string | null>(null);
  let current = $state('');
  let next = $state('');
  let pwError = $state<string | null>(null);
  let pwDone = $state(false);
  let busy = $state(false);

  async function changeLang(v: string) {
    langError = null;
    try {
      const me = await unwrap(
        api.PATCH('/api/v1/auth/me', { body: { language: v as 'en' | 'id' } }),
      );
      app.me = me;
      setLocale(v as 'en' | 'id');
    } catch (e) {
      langError = errorText(e);
    }
  }

  async function changePassword(e: SubmitEvent) {
    e.preventDefault();
    pwError = null;
    pwDone = false;
    if (next.length < 10) {
      pwError = m.err_weak_password();
      return;
    }
    busy = true;
    try {
      await unwrap(
        api.POST('/api/v1/auth/password', {
          body: { currentPassword: current, newPassword: next },
        }),
      );
      current = '';
      next = '';
      pwDone = true;
    } catch (err) {
      pwError = errorText(err);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.settings_title()} · Clovolio</title></svelte:head>

<section class="page">
  <h1>{m.settings_title()}</h1>
  <Card class="row-card">
    <div>
      <h2>{m.language()}</h2>
      <p class="help">{m.language_sub()}</p>
    </div>
    <Segmented
      label={m.language()}
      bind:value={lang}
      onchange={changeLang}
      options={[
        { value: 'en', label: 'English' },
        { value: 'id', label: 'Bahasa Indonesia' },
      ]}
    />
    {#if langError}<div class="full"><InlineError message={langError} /></div>{/if}
  </Card>

  <div class="grid">
    <Card class="col-card">
      <h2>{m.password_title()}</h2>
      <form onsubmit={changePassword} novalidate>
        <TextField
          label={m.current_password()}
          type="password"
          autocomplete="current-password"
          bind:value={current}
        />
        <TextField
          label={m.new_password()}
          type="password"
          autocomplete="new-password"
          help={m.password_help()}
          bind:value={next}
        />
        <InlineError message={pwError} />
        {#if pwDone}<Note>{m.password_changed()}</Note>{/if}
        <div>
          <Button type="submit" variant="ghost" loading={busy}>{m.change_password()}</Button>
        </div>
      </form>
    </Card>

    <Card class="col-card">
      <h2>{m.server_title()}</h2>
      <dl>
        <dt>{m.server_name_row()}</dt>
        <dd>{app.config?.serverName ?? ''}</dd>
        <dt>{m.server_version()}</dt>
        <dd class="num">{app.config?.version ?? ''}</dd>
        <dt>{m.server_base_row()}</dt>
        <dd>{app.me?.household.baseCurrency ?? ''}</dd>
      </dl>
    </Card>
  </div>
  <Slot name="settings.sections" />
</section>

<style>
  .page :global(.row-card) {
    padding: 16px 18px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px 16px;
    align-items: center;
    justify-content: space-between;
  }
  .page :global(.col-card) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .grid {
    --min: 320px;
  }
  .full {
    flex: 1 1 100%;
  }
  p {
    margin: 2px 0 0;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  dl {
    margin: 0;
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 8px 16px;
    font-size: 14px;
  }
  dt {
    color: var(--text-2);
  }
  dd {
    margin: 0;
    font-weight: 600;
  }
</style>
