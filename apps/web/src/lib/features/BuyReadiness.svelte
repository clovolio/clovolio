<script lang="ts">
  /** Shown on Check before buying until there is something to check against. */
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import { fmt, m } from '../i18n.ts';

  let {
    hasAccounts,
    latestMonth,
    currentMonth,
    hasFloor,
  }: {
    hasAccounts: boolean;
    latestMonth: string | null;
    currentMonth: string;
    hasFloor: boolean;
  } = $props();

  const steps = $derived([
    {
      done: hasAccounts,
      title: m.buy_step_accounts(),
      note: hasAccounts ? m.buy_step_done() : m.buy_step_accounts_help(),
      href: '/accounts',
      cta: m.buy_step_accounts_cta(),
      optional: false,
    },
    {
      done: !!latestMonth,
      title: m.buy_step_checkin(),
      note: latestMonth
        ? m.buy_step_checkin_done({ month: fmt.month(latestMonth) })
        : m.buy_step_checkin_help(),
      href: '/checkin',
      cta: m.start_checkin({ month: fmt.monthName(currentMonth) }),
      optional: false,
    },
    {
      done: hasFloor,
      title: m.buy_step_floor(),
      note: hasFloor ? m.buy_step_done() : m.buy_step_optional(),
      href: '/goals/new',
      cta: m.add_goal(),
      optional: true,
    },
  ]);
  // One main action: the first required step that is not done yet.
  const next = $derived(steps.findIndex((s) => !s.done && !s.optional));
</script>

<Card>
  <div class="ready">
    <div>
      <h2>{m.buy_setup_title()}</h2>
      <p class="sub">{m.buy_setup_sub()}</p>
    </div>
    <ol>
      {#each steps as s, i (s.href)}
        <li class:done={s.done}>
          <span class="mark" aria-hidden="true">{s.done ? '✓' : i + 1}</span>
          <span class="txt">
            <strong>{s.title}</strong>
            <span class="note">{s.note}</span>
          </span>
          {#if !s.done && (i === next || (s.optional && next === -1))}
            <Button href={s.href}>{s.cta}</Button>
          {:else if !s.done && s.optional}
            <Button href={s.href} variant="ghost">{s.cta}</Button>
          {/if}
        </li>
      {/each}
    </ol>
  </div>
</Card>

<style>
  .ready {
    display: flex;
    flex-direction: column;
    gap: 12px;
    padding: 18px 20px 6px;
  }
  h2 {
    font-size: 18px;
    margin: 0;
  }
  .sub {
    margin: 4px 0 0;
    font-size: 14px;
    color: var(--text-2);
  }
  ol {
    list-style: none;
    margin: 0;
    padding: 0;
    display: flex;
    flex-direction: column;
  }
  li {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 12px 0;
    border-top: 1px solid var(--border);
  }
  .mark {
    flex: none;
    width: 28px;
    height: 28px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    font-size: 13px;
    font-weight: 700;
    border: 1.5px solid var(--border-strong);
    color: var(--text-3);
  }
  .done .mark {
    background: var(--ink);
    border-color: var(--ink);
    color: var(--on-ink);
  }
  .txt {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
  .note {
    font-size: 13px;
    color: var(--text-3);
  }
  @media (max-width: 560px) {
    li {
      flex-wrap: wrap;
    }
    .txt {
      flex-basis: calc(100% - 40px);
    }
    li :global(.btn) {
      margin-left: 40px;
    }
  }
</style>
