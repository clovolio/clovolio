<script lang="ts">
  import { Icon } from '@clovolio/web';
  import { t } from './text.ts';
</script>

<a class="hello" href="/hello"><Icon name="plus" /><span>{t().nav}</span></a>

<style>
  .hello {
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 44px;
    padding: 10px 12px;
    border-radius: 8px;
    color: var(--text-2);
    font-weight: 600;
    text-decoration: none;
  }
  .hello:hover {
    background: var(--tint);
  }
</style>
