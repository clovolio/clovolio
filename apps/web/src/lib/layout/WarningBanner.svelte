<script lang="ts">
  import { m } from '../i18n.ts';
</script>

<div class="banner" role="status">
  <span>{m.http_warning()}</span>
  <a
    href="https://caddyserver.com/docs/quick-starts/reverse-proxy"
    rel="external noopener"
    target="_blank"
  >
    {m.http_warning_link()}
  </a>
</div>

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
  a {
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
    display: inline-flex;
    align-items: center;
  }
</style>
