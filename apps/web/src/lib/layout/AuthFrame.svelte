<script lang="ts">
  import type { Snippet } from 'svelte';
  import Kawung from '../ui/Kawung.svelte';
  import Logo from '../ui/Logo.svelte';
  import Badge from '../ui/Badge.svelte';
  import { m } from '../i18n.ts';
  let { children, foot }: { children: Snippet; foot?: Snippet } = $props();
</script>

<div class="login">
  <Kawung size={520} class="m1" />
  <Kawung size={360} class="m2" />
  <main id="main" class="card" tabindex="-1">
    <div class="head"><Logo /><span class="badge"><Badge>{m.login_badge()}</Badge></span></div>
    {@render children()}
  </main>
  {#if foot}<div class="foot">{@render foot()}</div>{/if}
</div>

<style>
  .login {
    position: relative;
    overflow: hidden;
    min-height: 100dvh;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    gap: 14px;
    padding: 40px 16px;
  }
  .login :global(.m1) {
    position: absolute;
    right: -170px;
    top: -150px;
    opacity: 0.1;
  }
  .login :global(.m2) {
    position: absolute;
    left: -150px;
    bottom: -140px;
    opacity: 0.08;
  }
  .card {
    position: relative;
    width: 100%;
    max-width: 420px;
    padding: 28px;
    display: flex;
    flex-direction: column;
    gap: 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    box-shadow: var(--shadow-card);
    outline: none;
  }
  .head {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .badge {
    margin-left: auto;
  }
  .foot {
    position: relative;
    font-size: 13px;
    color: var(--text-3);
    text-align: center;
  }
  @media (max-width: 760px) {
    .login {
      justify-content: flex-start;
      padding: 24px 14px;
    }
    .card {
      padding: 22px 18px;
    }
  }
</style>
