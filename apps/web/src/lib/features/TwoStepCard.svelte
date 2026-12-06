<script lang="ts">
  /** Two-step login setup (doc 05 §12): QR, first code, recovery codes shown once; turn off. */
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import Note from '../ui/Note.svelte';
  import TextField from '../ui/TextField.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { errorText } from '../labels.ts';
  import { m } from '../i18n.ts';

  let status = $state<{ enabled: boolean; recoveryCodesLeft: number } | null>(null);
  let setup = $state<{ secret: string; qr: string } | null>(null);
  let codes = $state<string[] | null>(null);
  let code = $state('');
  let password = $state('');
  let turningOff = $state(false);
  let error = $state<string | null>(null);
  let msg = $state<string | null>(null);
  let busy = $state(false);

  const load = async () => (status = await unwrap(api.GET('/api/v1/auth/totp/setup')));
  void load();

  async function run(fn: () => Promise<void>) {
    error = null;
    msg = null;
    busy = true;
    try {
      await fn();
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }

  const start = () =>
    run(async () => {
      setup = await unwrap(api.POST('/api/v1/auth/totp/setup'));
      code = '';
    });
  const confirm = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      codes = (await unwrap(api.POST('/api/v1/auth/totp/confirm', { body: { code } })))
        .recoveryCodes;
      setup = null;
      await load();
    });
  };
  const turnOff = (e: SubmitEvent) => {
    e.preventDefault();
    return run(async () => {
      await unwrap(api.DELETE('/api/v1/auth/totp/setup', { body: { password } }));
      password = '';
      turningOff = false;
      msg = m.totp_off_done();
      await load();
    });
  };
</script>

<Card class="ts-card">
  <h2>{m.totp_card_title()}</h2>
  {#if codes}
    <strong>{m.totp_codes_title()}</strong>
    <p class="help">{m.totp_codes_sub()}</p>
    <ul class="codes" aria-label={m.totp_codes_title()}>
      {#each codes as c (c)}<li><code>{c}</code></li>{/each}
    </ul>
    <div><Button onclick={() => (codes = null)}>{m.totp_codes_done()}</Button></div>
  {:else if setup}
    <p class="help">{m.totp_scan()}</p>
    <img src={setup.qr} alt={m.totp_qr_alt()} width="200" height="200" />
    <p class="help key">{m.totp_manual({ secret: setup.secret })}</p>
    <form onsubmit={confirm} novalidate>
      <TextField
        label={m.totp_code()}
        autocomplete="one-time-code"
        inputmode="numeric"
        bind:value={code}
      />
      <div class="acts">
        <Button type="submit" loading={busy}>{m.totp_confirm()}</Button>
        <Button variant="ghost" onclick={() => (setup = null)}>{m.cancel()}</Button>
      </div>
    </form>
  {:else if status}
    <p class="help">
      {status.enabled
        ? m.totp_card_on({ count: String(status.recoveryCodesLeft) })
        : m.totp_card_off()}
    </p>
    {#if !status.enabled}
      <div><Button variant="ghost" loading={busy} onclick={start}>{m.totp_turn_on()}</Button></div>
    {:else if turningOff}
      <form onsubmit={turnOff} novalidate>
        <TextField
          label={m.totp_off_password()}
          type="password"
          autocomplete="current-password"
          bind:value={password}
        />
        <div class="acts">
          <Button type="submit" variant="danger" loading={busy}>{m.totp_turn_off()}</Button>
          <Button variant="ghost" onclick={() => (turningOff = false)}>{m.cancel()}</Button>
        </div>
      </form>
    {:else}
      <div>
        <Button variant="ghost" onclick={() => (turningOff = true)}>{m.totp_turn_off()}</Button>
      </div>
    {/if}
  {/if}
  <InlineError message={error} />
  {#if msg}<Note>{msg}</Note>{/if}
</Card>

<style>
  :global(.ts-card) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  .help {
    margin: 0;
  }
  img {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
  }
  .key {
    overflow-wrap: anywhere;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  .codes {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(130px, 1fr));
    gap: 8px;
  }
  .codes code {
    display: block;
    background: var(--surface-2);
    border-radius: 8px;
    padding: 8px 10px;
    font-size: 15px;
  }
</style>
