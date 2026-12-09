<script lang="ts">
  /** After a major upgrade, owners are asked to download a backup. */
  import { api, unwrap } from '../api/client.ts';
  import { m } from '../i18n.ts';

  let notice = $state<{ from: string; to: string; snapshot: string | null } | null>(null);
  // Optional: without an answer there is simply no banner.
  void unwrap(api.GET('/api/v1/server/upgrade-notice'))
    .then((r) => (notice = r.notice))
    .catch(() => (notice = null));

  async function dismiss() {
    await unwrap(api.DELETE('/api/v1/server/upgrade-notice'));
    notice = null;
  }
</script>

{#if notice}
  <div class="banner" role="status">
    <span>
      {m.upgrade_notice({ from: notice.from, to: notice.to })}
      {#if notice.snapshot}{m.upgrade_snapshot({ file: notice.snapshot })}{/if}
    </span>
    <a href="/settings?section=backup" onclick={dismiss}>{m.upgrade_backup()}</a>
    <button type="button" onclick={dismiss}>{m.upgrade_dismiss()}</button>
  </div>
{/if}

<style>
  .banner {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 12px;
    align-items: center;
    padding: 10px 16px;
    background: var(--warn-bg);
    border-bottom: 1px solid var(--warn-border);
    color: var(--warn-fg);
    font-size: 14px;
  }
  span {
    flex: 1 1 280px;
    overflow-wrap: anywhere;
  }
  a,
  button {
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
  button {
    border: 0;
    background: none;
    font: inherit;
    cursor: pointer;
    text-decoration: underline;
  }
</style>
