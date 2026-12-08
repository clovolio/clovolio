<script lang="ts">
  /** Saved months with their totals; any of them can be reopened to fix a mistake. */
  import Badge from '../ui/Badge.svelte';
  import Card from '../ui/Card.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { Loader } from '../loader.svelte.ts';
  import { app } from '../stores/app.svelte.ts';
  import { fmt, m } from '../i18n.ts';

  let { current, onedit }: { current: string; onedit: (month: string, version: number) => void } =
    $props();

  const list = new Loader(async () =>
    (await unwrap(api.GET('/api/v1/checkins', { params: { query: { limit: 24 } } }))).items.filter(
      (x) => x.month !== current && (x.status === 'saved' || x.editing),
    ),
  );
  const base = $derived(app.summary?.baseCurrency ?? app.me?.household.baseCurrency ?? 'IDR');
</script>

{#if list.data?.length}
  <Card class="past-card">
    <h2>{m.past_months_title()}</h2>
    <p class="help">{m.past_months_help()}</p>
    <ul>
      {#each list.data as x (x.month)}
        <li>
          <span class="mon">
            <strong>{fmt.month(x.month, true)}</strong>
            {#if x.editing}<Badge>{m.badge_editing()}</Badge>{:else if x.edited}<Badge>
                {m.badge_edited()}
              </Badge>{:else if x.origin === 'imported'}<Badge>{m.badge_imported()}</Badge>{/if}
          </span>
          <span class="num tot">{x.total ? fmt.money(x.total, base) : '—'}</span>
          {#if x.editing}
            <a class="act" href="/checkin?month={x.month}">{m.edit()}</a>
          {:else}
            <button
              type="button"
              class="act"
              aria-label={m.edit_this_month({ month: fmt.month(x.month, true) })}
              onclick={() => onedit(x.month, x.version)}
            >
              {m.edit()}
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </Card>
{/if}

<style>
  :global(.past-card) {
    padding: 16px 18px 8px;
  }
  h2 {
    font-size: 16px;
    margin: 0;
  }
  .help {
    margin: 4px 0 6px;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 6px 0;
    border-top: 1px solid var(--line);
  }
  .mon {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px 10px;
  }
  .tot {
    font-weight: 700;
  }
  .act {
    background: none;
    border: 0;
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
    min-width: 44px;
    display: inline-flex;
    align-items: center;
    justify-content: flex-end;
    text-decoration: none;
  }
  .act:hover {
    text-decoration: underline;
  }
</style>
