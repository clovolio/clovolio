<script lang="ts">
  import type { Snippet } from 'svelte';
  import Mark from '../ui/Mark.svelte';
  import Logo from '../ui/Logo.svelte';
  let { children, foot }: { children: Snippet; foot?: Snippet } = $props();
</script>

<div class="login">
  <Mark size={520} class="m1" />
  <Mark size={360} class="m2" />
  <main id="main" class="card" tabindex="-1">
    <!-- "Self-hosted" is in the footer line under the card. -->
    <div class="head"><Logo /></div>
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
    /* On a narrow screen the large top mark only shows as a stray band at the edge. */
    .login :global(.m1) {
      display: none;
    }
  }
</style>
