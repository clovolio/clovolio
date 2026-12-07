<script lang="ts">
  import Card from '../lib/ui/Card.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import StrengthMeter from '../lib/ui/StrengthMeter.svelte';
  import MatchNote from '../lib/ui/MatchNote.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Note from '../lib/ui/Note.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import Slot from '../lib/Slot.svelte';
  import CurrenciesCard from '../lib/features/CurrenciesCard.svelte';
  import PricesCard from '../lib/features/PricesCard.svelte';
  import BackupCard from '../lib/features/BackupCard.svelte';
  import RemindersCard from '../lib/features/RemindersCard.svelte';
  import TwoStepCard from '../lib/features/TwoStepCard.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import AiCard from '../lib/features/AiCard.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import type { ServerInfo, Settings } from '../lib/api/types.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { router } from '../lib/router/router.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { getLocale, m, setLocale } from '../lib/i18n.ts';

  let lang = $state(getLocale());
  let langError = $state<string | null>(null);
  let current = $state('');
  let next = $state('');
  let confirmNext = $state('');
  let pwError = $state<string | null>(null);
  let pwDone = $state(false);
  let busy = $state(false);
  let settings = $state<Settings | null>(null);
  let info = $state<ServerInfo | null>(null);

  void unwrap(api.GET('/api/v1/settings')).then((s) => (settings = s));
  if (app.isOwner) void unwrap(api.GET('/api/v1/server-info')).then((i) => (info = i));
  void app.refreshPrices();

  async function changeLang(v: string) {
    langError = null;
    try {
      app.me = await unwrap(api.PATCH('/api/v1/auth/me', { body: { language: v as 'en' | 'id' } }));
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
    if (confirmNext !== next) {
      pwError = m.err_password_mismatch();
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
      confirmNext = '';
      pwDone = true;
    } catch (err) {
      pwError = errorText(err);
    } finally {
      busy = false;
    }
  }
  const yes = (b: boolean) => (b ? m.configured() : m.not_configured());

  // One section at a time, each with its own link (?section=…). Viewers see their own settings only.
  type Section = 'general' | 'prices' | 'reminders' | 'backup' | 'security' | 'server';
  const sections = $derived<{ id: Section; label: string }[]>(
    (
      [
        ['general', m.settings_sec_general()],
        ['prices', m.settings_sec_prices()],
        ['reminders', m.settings_sec_reminders()],
        ['backup', m.settings_sec_backup()],
        ['security', m.settings_sec_security()],
        ['server', m.settings_sec_server()],
      ] as [Section, string][]
    )
      .filter(([id]) => app.isOwner || id === 'general' || id === 'reminders' || id === 'security')
      .map(([id, label]) => ({ id, label })),
  );
  const section = $derived<Section>(
    sections.find((x) => x.id === router.query.get('section'))?.id ?? 'general',
  );
</script>

<svelte:head><title>{m.settings_title()} · Clovolio</title></svelte:head>

<section class="page">
  <h1>{m.settings_title()}</h1>
  <div class="layout">
    <nav class="secnav" aria-label={m.settings_sections()}>
      {#each sections as x (x.id)}
        <a href="/settings?section={x.id}" aria-current={section === x.id ? 'page' : undefined}>
          {x.label}
        </a>
      {/each}
    </nav>
    <div class="content">
      {#if section === 'general'}
        {#if app.isOwner}
          {#if settings}<CurrenciesCard
              {settings}
              onchanged={(s) => (settings = s)}
            />{:else}<Skeleton h={220} r={12} />{/if}
        {/if}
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
        {#if app.isOwner && app.features.ai}<AiCard />{/if}
      {:else if section === 'prices'}
        <PricesCard />
      {:else if section === 'reminders'}
        <RemindersCard />
      {:else if section === 'backup'}
        <BackupCard />
      {:else if section === 'security'}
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
              help={next ? undefined : m.password_help()}
              bind:value={next}
            >
              {#snippet below()}<StrengthMeter value={next} min={10} />{/snippet}
            </TextField>
            <TextField
              label={m.confirm_new_password()}
              type="password"
              autocomplete="new-password"
              bind:value={confirmNext}
            >
              {#snippet below()}<MatchNote value={next} confirm={confirmNext} />{/snippet}
            </TextField>
            <InlineError message={pwError} />
            {#if pwDone}<Note>{m.password_changed()}</Note>{/if}
            <div>
              <Button type="submit" variant="ghost" loading={busy}>{m.change_password()}</Button>
            </div>
          </form>
        </Card>
        <TwoStepCard />
      {:else if section === 'server'}
        <Card class="col-card">
          <div class="srv-head">
            <h2>{m.server_title()}</h2>
            <Badge>v{app.config?.version ?? ''}</Badge>
          </div>
          <dl>
            <dt>{m.server_name_row()}</dt>
            <dd>{app.config?.serverName ?? ''}</dd>
            <dt>{m.server_version()}</dt>
            <dd class="num">{app.config?.version ?? ''}</dd>
            {#if info}
              <dt>{m.server_database()}</dt>
              <dd>{info.database === 'sqlite' ? 'SQLite' : 'Postgres'}</dd>
              <dt>{m.server_users()}</dt>
              <dd class="num">{info.users}</dd>
              <dt>{m.server_smtp()}</dt>
              <dd>{yes(info.smtp)}</dd>
              <dt>{m.server_price_key()}</dt>
              <dd>{yes(info.coingeckoKey)}</dd>
              <dt>{m.server_ai_key()}</dt>
              <dd>{yes(info.aiKey)}</dd>
              <dt>{m.server_tz()}</dt>
              <dd>{info.timeZone}</dd>
            {/if}
          </dl>
          {#if app.isOwner}
            <div class="srv-acts">
              <Button variant="ghost" href="/household">{m.server_add_user()}</Button>
              <Button variant="ghost" href="/settings?section=backup">
                {m.server_backup_now()}
              </Button>
            </div>
          {/if}
        </Card>
      {/if}
    </div>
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
  .layout {
    display: grid;
    grid-template-columns: 190px minmax(0, 1fr);
    gap: 20px;
    align-items: start;
  }
  .secnav {
    position: sticky;
    top: 16px;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .secnav a {
    display: flex;
    align-items: center;
    min-height: 44px;
    padding: 0 12px;
    border-radius: var(--r-input);
    color: var(--text-2);
    font-weight: 600;
    text-decoration: none;
  }
  .secnav a:hover {
    background: var(--surface-2);
    color: var(--ink);
  }
  .secnav a[aria-current='page'] {
    background: var(--ink);
    color: var(--on-ink);
  }
  .content {
    display: flex;
    flex-direction: column;
    gap: 16px;
    min-width: 0;
  }
  @media (max-width: 760px) {
    .layout {
      grid-template-columns: minmax(0, 1fr);
      gap: 12px;
    }
    .secnav {
      position: static;
      flex-direction: row;
      flex-wrap: wrap;
      gap: 6px;
    }
    .secnav a {
      min-height: 40px;
      border: 1px solid var(--border);
      background: var(--surface);
      font-size: 14px;
    }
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
  .srv-head {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 10px;
  }
  .srv-acts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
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
