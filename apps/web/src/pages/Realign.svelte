<script lang="ts">
  import { savePlan } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import { api, unwrap } from '../lib/api/client.ts';
  import { errorText } from '../lib/labels.ts';
  import { navigate, router } from '../lib/router/router.svelte.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { flow, type PlanChoice } from '../lib/stores/checkin-flow.svelte.ts';
  import { fmt, m } from '../lib/i18n.ts';

  const month = router.query.get('month') ?? '';
  // Without a review in memory (reload), go back through the review step.
  if (!flow.review || flow.month !== month)
    navigate(`/checkin/review?month=${month}`, { replace: true });

  const broken = $derived(
    flow.review?.goals.filter((g) => g.evaluation.broken && !g.planned) ?? [],
  );
  let step = $state(0);
  let error = $state<string | null>(null);
  let noteError = $state(false);
  let busy = $state(false);

  const goal = $derived(broken[step]);
  const base = $derived(flow.review?.baseCurrency ?? 'IDR');
  $effect(() => {
    if (goal && !flow.plans[goal.id])
      flow.plans[goal.id] = {
        option: 'save',
        months: goal.realign?.save.months ?? 3,
        note: '',
      } as PlanChoice;
  });
  const choice = $derived(goal ? flow.plans[goal.id] : undefined);
  const ro = $derived(goal?.realign);
  const unit = $derived(goal?.evaluation.unit ?? base);
  const save = $derived(ro && choice ? savePlan(ro.gap, unit, month, choice.months) : null);
  const fromName = $derived(
    ro?.move.holdingId
      ? (flow.review?.moveSources.find((s) => s.id === ro.move.holdingId)?.name ?? null)
      : null,
  );

  async function next() {
    error = null;
    if (!goal || !choice) return;
    if (choice.note.trim().length < 3) {
      noteError = true;
      document.getElementById('mistake')?.focus();
      return;
    }
    noteError = false;
    if (step < broken.length - 1) {
      step += 1;
      window.scrollTo(0, 0);
      return;
    }
    busy = true;
    try {
      await unwrap(
        api.POST('/api/v1/checkins/{month}/save', {
          params: { path: { month } },
          body: {
            version: flow.version!,
            moves: flow.moves,
            plans: broken.map((g) => ({
              goalId: g.id,
              option: flow.plans[g.id]!.option,
              months: flow.plans[g.id]!.months,
              note: flow.plans[g.id]!.note,
            })),
          },
        }),
      );
      flow.clear();
      await app.refreshSummary();
      navigate('/', { replace: true });
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.nav_checkin()} · Clovolio</title></svelte:head>

{#if goal && ro && choice}
  <section class="page narrow">
    <div>
      {#if broken.length > 1}<p class="step">
          {m.realign_step({ n: String(step + 1), total: String(broken.length) })}
        </p>{/if}
      <h1>{m.realign_title({ name: goal.name })}</h1>
      <p class="sub num">
        {m.realign_sub({ gap: fmt.money(ro.gap, unit), floor: fmt.money(goal.amount, unit) })}
      </p>
    </div>
    {#if goal.lesson}
      <p class="ingat">
        <strong>{m.ingat()}</strong>
        {m.ingat_last_time({ month: fmt.month(goal.lesson.month), text: goal.lesson.text })}
      </p>
    {/if}

    <fieldset>
      <legend>{m.plan_legend()}</legend>
      <label class="opt" class:on={choice.option === 'move'}>
        <input type="radio" name="plan" value="move" bind:group={choice.option} />
        <span>
          <strong>
            {fromName
              ? m.opt_move_title({ amount: fmt.money(ro.move.amount, unit), from: fromName })
              : m.opt_move_title_any({ amount: fmt.money(ro.move.amount, unit) })}
          </strong>
          <span class="d">
            {ro.move.holdingBaseValue
              ? m.opt_move_detail({ value: fmt.money(ro.move.holdingBaseValue, base) })
              : m.opt_move_detail_any()}
          </span>
        </span>
      </label>
      <label class="opt" class:on={choice.option === 'save'}>
        <input type="radio" name="plan" value="save" bind:group={choice.option} />
        <span>
          <strong>
            {m.opt_save_title({
              amount: fmt.money(save!.perMonth, unit),
              months: String(choice.months),
            })}
          </strong>
          <span class="d">{m.opt_save_detail({ month: fmt.month(save!.backBy, true) })}</span>
        </span>
      </label>
      {#if choice.option === 'save'}
        <div class="months">
          <label for="plan-months">{m.months_label()}</label>
          <select id="plan-months" class="inp" bind:value={choice.months}>
            {#each Array.from({ length: 12 }, (_, i) => i + 1) as n (n)}<option value={n}>
                {n}
              </option>{/each}
          </select>
        </div>
      {/if}
      <label class="opt" class:on={choice.option === 'lower'}>
        <input type="radio" name="plan" value="lower" bind:group={choice.option} />
        <span>
          <strong>{m.opt_lower_title({ amount: fmt.money(ro.lower.newAmount, unit) })}</strong>
          <span class="d">{m.opt_lower_detail()}</span>
        </span>
      </label>
    </fieldset>

    <div class="fld">
      <label for="mistake">{m.mistake_label()}</label>
      <textarea
        id="mistake"
        class="inp"
        rows="3"
        maxlength="1000"
        bind:value={choice.note}
        placeholder={m.mistake_ph()}
        aria-invalid={noteError ? 'true' : undefined}
        aria-describedby={noteError ? 'mistake-err' : undefined}></textarea>
      {#if noteError}<p id="mistake-err" class="err" role="alert">{m.mistake_required()}</p>{/if}
    </div>

    <InlineError message={error} />
    <div class="acts">
      <Button onclick={next} loading={busy}>
        {step < broken.length - 1 ? m.next_floor() : m.save_plan_checkin()}
      </Button>
      <Button
        variant="ghost"
        onclick={() => (step > 0 ? (step -= 1) : navigate(`/checkin/review?month=${month}`))}
      >
        {m.back()}
      </Button>
    </div>
  </section>
{/if}

<style>
  .narrow {
    max-width: none;
  }
  .step {
    margin: 0 0 4px;
    font-size: 13px;
    font-weight: 700;
    color: var(--text-3);
  }
  .ingat {
    margin: 0;
    background: var(--surface-2);
    border-radius: 10px;
    padding: 12px 14px;
    overflow-wrap: anywhere;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    flex-direction: column;
    gap: 10px;
  }
  legend {
    font-weight: 700;
    margin-bottom: 8px;
  }
  .opt {
    display: flex;
    gap: 12px;
    align-items: flex-start;
    background: var(--surface);
    border: 1px solid var(--border-strong);
    border-radius: 10px;
    padding: 14px 16px;
    cursor: pointer;
  }
  .opt.on {
    border: 2px solid var(--ink);
    padding: 13px 15px;
  }
  .opt input {
    width: 20px;
    height: 20px;
    margin: 2px 0 0;
    accent-color: var(--ink);
    flex: none;
  }
  .d {
    display: block;
    font-size: 14px;
    color: var(--text-2);
  }
  .months {
    display: flex;
    gap: 10px;
    align-items: center;
    padding-left: 48px;
  }
  .months label,
  .fld label {
    font-weight: 700;
    font-size: 14px;
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .inp {
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  textarea.inp {
    width: 100%;
    resize: vertical;
  }
  .inp[aria-invalid='true'] {
    border-color: var(--bad);
  }
  .err {
    margin: 0;
    color: var(--bad-fg);
    font-size: 14px;
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
</style>
