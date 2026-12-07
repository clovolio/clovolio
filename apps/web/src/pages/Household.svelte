<script lang="ts">
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import Note from '../lib/ui/Note.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import SelectField from '../lib/ui/SelectField.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import TextField from '../lib/ui/TextField.svelte';
  import RowMenu from '../lib/ui/RowMenu.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { Loader } from '../lib/loader.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';

  const data = new Loader(async () => {
    const [users, viewers] = await Promise.all([
      unwrap(api.GET('/api/v1/users')),
      unwrap(api.GET('/api/v1/household/viewers')),
    ]);
    return { ...users, viewers };
  });

  let email = $state('');
  let role = $state('viewer');
  let inviteError = $state<string | null>(null);
  let inviteMsg = $state<string | null>(null);
  let link = $state<string | null>(null);
  let copied = $state(false);
  let busy = $state(false);
  let actionError = $state<string | null>(null);
  let confirmRemove = $state<string | null>(null);
  let shareMsg = $state<string | null>(null);
  let showInvite = $state(false);

  async function invite(e: SubmitEvent) {
    e.preventDefault();
    inviteError = null;
    inviteMsg = null;
    link = null;
    copied = false;
    if (!email.includes('@')) {
      inviteError = m.err_required();
      return;
    }
    busy = true;
    try {
      const sent = email.trim();
      const res = await unwrap(
        api.POST('/api/v1/users', {
          body: { email: sent, role: role as 'owner' | 'viewer' },
        }),
      );
      if (res.emailSent) inviteMsg = m.invite_sent({ email: sent });
      else link = res.link;
      if (link) inviteMsg = m.invite_link_ready({ email: sent });
      email = '';
      await data.load();
    } catch (err) {
      inviteError = errorText(err);
    } finally {
      busy = false;
    }
  }

  async function copy() {
    if (!link) return;
    try {
      await navigator.clipboard.writeText(link);
      copied = true;
    } catch {
      copied = false;
    }
  }

  async function act(fn: () => Promise<unknown>) {
    actionError = null;
    try {
      await fn();
      await data.load();
    } catch (err) {
      actionError = errorText(err);
    }
  }

  const setRole = (id: string, r: 'owner' | 'viewer') =>
    act(() =>
      unwrap(api.PATCH('/api/v1/users/{id}', { params: { path: { id } }, body: { role: r } })),
    );
  const remove = (id: string) =>
    act(async () => {
      await unwrap(api.DELETE('/api/v1/users/{id}', { params: { path: { id } } }));
      confirmRemove = null;
    });
  const revoke = (id: string) =>
    act(() => unwrap(api.DELETE('/api/v1/invites/{id}', { params: { path: { id } } })));

  async function share(key: 'amounts' | 'notes' | 'alerts', on: boolean) {
    if (!data.data) return;
    shareMsg = null;
    actionError = null;
    try {
      data.data.viewers = await unwrap(
        api.PUT('/api/v1/household/viewers', { body: { ...data.data.viewers, [key]: on } }),
      );
      shareMsg = m.share_saved();
    } catch (err) {
      actionError = errorText(err);
    }
  }

  const initial = (name: string) => name.trim().slice(0, 1).toUpperCase() || '?';
</script>

<svelte:head><title>{m.nav_household()} · Clovolio</title></svelte:head>

<section class="page narrow">
  <div>
    <h1>{m.nav_household()}</h1>
    <p class="sub">{m.household_sub()}</p>
  </div>

  {#if data.error}
    <PageError message={data.error} onretry={() => data.load()} />
  {:else if !data.data}
    <Skeleton h={180} r={12} />
  {:else}
    <Card class="list-card">
      <h2>{m.members_title()}</h2>
      <ul>
        {#each data.data.members as u (u.id)}
          {@const me = u.id === app.me?.user.id}
          <li>
            <span class="avatar" aria-hidden="true">{initial(u.name)}</span>
            <span class="grow">
              <strong>{me ? m.member_you({ name: u.name }) : u.name}</strong>
              <span class="meta">
                {u.role === 'owner' ? m.role_owner_sub() : m.role_viewer_sub()}
                {#if u.lastLoginAt}· {m.last_login({ date: fmt.date(u.lastLoginAt) })}{/if}
              </span>
            </span>
            <span class="badge" class:ok={u.role === 'owner'}>
              {u.role === 'owner' ? m.role_owner() : m.role_viewer()}
            </span>
            {#if !me}
              <RowMenu label={m.actions_for({ name: u.name })}>
                <button
                  type="button"
                  onclick={() => setRole(u.id, u.role === 'owner' ? 'viewer' : 'owner')}
                >
                  {u.role === 'owner' ? m.make_viewer() : m.make_owner()}
                </button>
                <button type="button" onclick={() => (confirmRemove = u.id)}>
                  {m.remove_member({ name: u.name })}
                </button>
              </RowMenu>
              {#if confirmRemove === u.id}
                <span class="confirm" role="alert">
                  {m.remove_confirm({ name: u.name })}
                  <Button variant="danger" onclick={() => remove(u.id)}>{m.remove_yes()}</Button>
                  <Button variant="ghost" onclick={() => (confirmRemove = null)}>
                    {m.cancel()}
                  </Button>
                </span>
              {/if}
            {/if}
          </li>
        {/each}
        {#each data.data.invites as i (i.id)}
          <li>
            <span class="avatar pending" aria-hidden="true">{initial(i.email)}</span>
            <span class="grow">
              <strong class="mail">{i.email}</strong>
              <span class="meta">
                {i.role === 'owner' ? m.role_owner() : m.role_viewer()} · {m.invite_expires({
                  date: fmt.dateTime(i.expiresAt),
                })}
              </span>
            </span>
            <span class="badge">{m.invited_badge()}</span>
            <RowMenu label={m.actions_for({ name: i.email })}>
              <button type="button" onclick={() => revoke(i.id)}>
                {m.revoke_invite({ email: i.email })}
              </button>
            </RowMenu>
          </li>
        {/each}
      </ul>
      {#if showInvite}
        <form class="invite" onsubmit={invite} novalidate>
          <div class="email">
            <TextField
              label={data.data.emailEnabled ? m.invite_label_email() : m.invite_label_link()}
              type="email"
              autocomplete="off"
              placeholder="name@example.com"
              bind:value={email}
            />
          </div>
          <SelectField
            label={m.invite_role()}
            bind:value={role}
            options={[
              { value: 'viewer', label: m.role_viewer() },
              { value: 'owner', label: m.role_owner() },
            ]}
          />
          <Button type="submit" loading={busy}>{m.invite_send()}</Button>
          <Button variant="ghost" onclick={() => (showInvite = false)}>{m.cancel()}</Button>
        </form>
      {:else}
        <button type="button" class="addm" onclick={() => (showInvite = true)}>
          {m.invite_someone()}
        </button>
      {/if}
      <InlineError message={inviteError} />
      {#if inviteMsg}
        <Note>
          {inviteMsg}
          {#if link}
            <span class="link">
              <code>{link}</code>
              <Button variant="ghost" onclick={copy}>{copied ? m.copied() : m.copy_link()}</Button>
            </span>
          {/if}
        </Note>
      {/if}
    </Card>
    <InlineError message={actionError} />

    <Card class="list-card">
      <h2>{m.share_title()}</h2>
      {#each [['amounts', m.share_amounts], ['notes', m.share_notes], ['alerts', m.share_alerts]] as const as [key, label] (key)}
        <label class="toggle">
          <input
            type="checkbox"
            role="switch"
            checked={data.data.viewers[key]}
            onchange={(e) => share(key, e.currentTarget.checked)}
          />
          <span>{label()}</span>
        </label>
      {/each}
      {#if shareMsg}<p class="help" role="status">{shareMsg}</p>{/if}
    </Card>
  {/if}
</section>

<style>
  .narrow {
    max-width: 720px;
  }
  .page :global(.list-card) {
    padding: 4px 16px 8px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px 12px;
    padding: 12px 0;
  }
  li + li {
    border-top: 1px solid var(--line);
  }
  .avatar {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 50%;
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    background: var(--ink);
    color: var(--gold);
  }
  .avatar.pending {
    background: var(--line);
    color: var(--text-2);
  }
  .grow {
    flex: 1 1 200px;
    min-width: 0;
  }
  .grow strong {
    display: block;
    overflow-wrap: anywhere;
  }
  .meta {
    font-size: 13px;
    color: var(--text-2);
  }
  .badge {
    font-size: 12px;
    font-weight: 700;
    border-radius: 999px;
    padding: 3px 10px;
    background: var(--warn-bg);
    color: var(--warn-fg);
  }
  .badge.ok {
    background: var(--ok-bg);
    color: var(--ok-fg);
  }
  .confirm {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .confirm {
    font-size: 14px;
  }
  .addm {
    background: none;
    border: 0;
    padding: 0 2px;
    margin: 4px 0;
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
  }
  .invite {
    border-top: 1px solid var(--line);
    padding: 12px 0 8px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: flex-end;
  }
  .email {
    flex: 1 1 260px;
  }
  .link {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    margin-top: 8px;
  }
  code {
    overflow-wrap: anywhere;
    font-size: 13px;
  }
  h2 {
    margin: 12px 0 4px;
    font-size: 18px;
  }
  .toggle {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 0;
    min-height: 44px;
    cursor: pointer;
  }
  .toggle + .toggle {
    border-top: 1px solid var(--line);
  }
  .toggle {
    justify-content: space-between;
  }
  .toggle span {
    order: -1;
  }
  /* A checkbox drawn as an on/off switch (role="switch"). */
  .toggle input {
    appearance: none;
    flex: none;
    margin: 0;
    width: 44px;
    height: 26px;
    border-radius: 13px;
    background: var(--border-strong);
    position: relative;
    cursor: pointer;
    transition: background var(--t-hover);
  }
  .toggle input::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--surface);
    transition: transform var(--t-hover);
  }
  .toggle input:checked {
    background: var(--ink);
  }
  .toggle input:checked::after {
    transform: translateX(18px);
  }
</style>
