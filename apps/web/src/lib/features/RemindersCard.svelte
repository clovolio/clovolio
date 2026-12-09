<script lang="ts">
  /** Reminder switches (owners) and web push on this device (everyone). */
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import Note from '../ui/Note.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { app } from '../stores/app.svelte.ts';
  import { errorText } from '../labels.ts';
  import { m } from '../i18n.ts';

  type Reminders = { monthly: boolean; weekly: boolean; cooling: boolean };
  let reminders = $state<Reminders | null>(null);
  let error = $state<string | null>(null);
  if (app.isOwner)
    void unwrap(api.GET('/api/v1/reminders'))
      .then((r) => (reminders = r))
      .catch((e) => (error = errorText(e)));

  async function toggle(key: keyof Reminders, on: boolean) {
    if (!reminders) return;
    error = null;
    try {
      reminders = await unwrap(api.PUT('/api/v1/reminders', { body: { ...reminders, [key]: on } }));
    } catch (e) {
      error = errorText(e);
    }
  }

  // Web push on this device.
  const supported =
    typeof window !== 'undefined' &&
    'serviceWorker' in navigator &&
    'PushManager' in window &&
    'Notification' in window;
  let pushOn = $state(false);
  let denied = $state(supported && Notification.permission === 'denied');
  let busy = $state(false);

  async function registration() {
    return (await navigator.serviceWorker.getRegistration()) ?? null;
  }
  // A subscription can only exist once notifications are allowed, so the push service is only
  // asked then. (Asking a browser without one, such as the WebKit build used in tests, reloads
  // the page.)
  if (supported && Notification.permission === 'granted')
    void registration()
      .then(async (reg) => {
        pushOn = !!(await reg?.pushManager.getSubscription());
      })
      .catch(() => (pushOn = false));

  function keyBytes(b64: string) {
    const s = atob(
      (b64 + '='.repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'),
    );
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  }

  async function enable() {
    busy = true;
    error = null;
    try {
      if ((await Notification.requestPermission()) !== 'granted') {
        denied = Notification.permission === 'denied';
        return;
      }
      const reg = (await registration()) ?? (await navigator.serviceWorker.register('/sw.js'));
      const { publicKey } = await unwrap(api.GET('/api/v1/push/key'));
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyBytes(publicKey),
      });
      const json = sub.toJSON() as { endpoint: string; keys: { p256dh: string; auth: string } };
      await unwrap(
        api.POST('/api/v1/push/subscriptions', {
          body: { endpoint: json.endpoint, keys: json.keys },
        }),
      );
      pushOn = true;
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }

  async function disable() {
    busy = true;
    error = null;
    try {
      const sub = await (await registration())?.pushManager.getSubscription();
      if (sub) {
        await unwrap(
          api.DELETE('/api/v1/push/subscriptions', { body: { endpoint: sub.endpoint } }),
        );
        await sub.unsubscribe();
      }
      pushOn = false;
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<Card class="rem-card">
  <h2>{m.reminders_title()}</h2>
  {#if reminders}
    {#each [['monthly', m.reminder_monthly, m.reminder_monthly_sub], ['weekly', m.reminder_weekly, m.reminder_weekly_sub], ['cooling', m.reminder_cooling, m.reminder_cooling_sub]] as const as [key, label, sub] (key)}
      <label class="toggle">
        <input
          type="checkbox"
          checked={reminders[key]}
          onchange={(e) => toggle(key, e.currentTarget.checked)}
        />
        <span><strong>{label()}</strong><span class="meta">{sub()}</span></span>
      </label>
    {/each}
    {#if !app.features.email}<Note tone="plain">{m.reminder_no_email()}</Note>{/if}
  {/if}

  <div class="push">
    <span>
      <strong>{m.push_title()}</strong>
      <span class="meta">
        {!supported
          ? m.push_unsupported()
          : denied
            ? m.push_denied()
            : pushOn
              ? m.push_on()
              : m.push_off()}
      </span>
    </span>
    {#if supported && !denied}
      {#if pushOn}
        <Button variant="ghost" loading={busy} onclick={disable}>{m.push_disable()}</Button>
      {:else}
        <Button variant="ghost" loading={busy} onclick={enable}>{m.push_enable()}</Button>
      {/if}
    {/if}
  </div>
  <InlineError message={error} />
</Card>

<style>
  :global(.rem-card) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  h2 {
    margin: 0 0 4px;
    font-size: 18px;
  }
  .toggle {
    display: flex;
    gap: 12px;
    align-items: center;
    padding: 10px 0;
    min-height: 44px;
    border-bottom: 1px solid var(--line);
    cursor: pointer;
  }
  .toggle input {
    width: 20px;
    height: 20px;
    flex: none;
    margin: 0;
  }
  .toggle strong,
  .push strong {
    display: block;
  }
  .meta {
    display: block;
    font-size: 13px;
    color: var(--text-2);
  }
  .push {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    justify-content: space-between;
    padding-top: 10px;
  }
</style>
