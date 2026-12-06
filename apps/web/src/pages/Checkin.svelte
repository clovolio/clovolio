<script lang="ts">
  import {
    MissingRateError,
    basePerUnit,
    convert,
    getUnit,
    requiredRateUnits,
    roundTo,
    sum,
    usdPerBaseFromUsd,
    usdPerUnitFromBase,
    type AssetClass,
  } from '@clovolio/core';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import Badge from '../lib/ui/Badge.svelte';
  import ClassChip from '../lib/ui/ClassChip.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import EmptyState from '../lib/ui/EmptyState.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import PageError from '../lib/ui/PageError.svelte';
  import Skeleton from '../lib/ui/Skeleton.svelte';
  import AddHoldingForm from '../lib/features/AddHoldingForm.svelte';
  import AddPlatformForm from '../lib/features/AddPlatformForm.svelte';
  import { ApiError, api, unwrap } from '../lib/api/client.ts';
  import type { CheckinForm, Platform } from '../lib/api/types.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { navigate, router } from '../lib/router/router.svelte.ts';
  import { flow } from '../lib/stores/checkin-flow.svelte.ts';
  import SelectField from '../lib/ui/SelectField.svelte';
  import { errorText, sourceLabel } from '../lib/labels.ts';
  import { fmt, m } from '../lib/i18n.ts';

  let form = $state<CheckinForm | null>(null);
  let loadError = $state<string | null>(null);
  let values = $state<Record<string, string>>({});
  let rateIn = $state<Record<string, string>>({});
  let note = $state('');
  let expanded = $state<Record<string, boolean>>({});
  let addingTo = $state<string | null>(null);
  let error = $state<string | null>(null);
  let missing = $state<string[]>([]);
  let busy = $state(false);
  let saved = $state(false);

  type RateSource = 'provider' | 'history' | 'manual';
  let rateSrc = $state<Record<string, RateSource>>({});
  let picking = $state(false);
  let pickMonth = $state('');

  async function load() {
    loadError = null;
    try {
      const current =
        app.summary?.currentMonth ?? (await unwrap(api.GET('/api/v1/summary'))).currentMonth;
      const month = router.query.get('month') ?? current;
      const f = await unwrap(
        api.GET('/api/v1/checkins/{month}/form', { params: { path: { month } } }),
      );
      const from = f.checkin?.values ?? f.previous?.values ?? {};
      for (const p of f.platforms)
        for (const h of p.holdings) {
          if (values[h.id] === undefined)
            values[h.id] = from[h.id] !== undefined ? fmt.input(from[h.id]!, h.unit) : '';
        }
      // Rate layers: last month (carried, counts as typed) < price feed or that month's history < saved draft.
      const feed = { ...f.cachedRates, ...f.historyRates };
      const rates = { ...(f.previous?.rates ?? {}), ...feed, ...(f.checkin?.rates ?? {}) };
      const srcOf = (u: string): RateSource =>
        (f.checkin?.rateSources[u] as RateSource | undefined) ??
        (f.historyRates[u] ? 'history' : f.cachedRates[u] ? 'provider' : 'manual');
      const base = f.baseCurrency;
      if (rates[base]) {
        for (const [u, r] of Object.entries(rates)) {
          if (rateIn[u] !== undefined || u === base) continue;
          rateIn[u] = fmt.input(roundTo(basePerUnit(r, rates[base]!), 8), 'BTC');
          rateSrc[u] = srcOf(u);
        }
        if (base !== 'USD' && rateIn.USD === undefined) {
          rateIn.USD = fmt.input(roundTo(basePerUnit('1', rates[base]!), 6), 'BTC');
          rateSrc.USD = srcOf(base);
        }
      }
      if (f.checkin?.note && !note) note = f.checkin.note;
      form = f;
      saved = f.checkin?.status === 'saved';
    } catch (e) {
      loadError = errorText(e);
    }
  }
  void load();

  const base = $derived(form?.baseCurrency ?? 'IDR');
  const month = $derived(form?.month ?? '');
  const allHoldings = $derived(
    form
      ? form.platforms.flatMap((p) => p.holdings.map((h) => ({ ...h, platformStatus: p.status })))
      : [],
  );
  const openHoldings = (p: Platform) => p.holdings.filter((h) => h.status === 'open');
  const parsed = $derived(
    Object.fromEntries(Object.entries(values).map(([k, v]) => [k, fmt.parse(v)])),
  );
  const amountOf = (id: string) => parsed[id] ?? '0';

  const usdRates = $derived.by(() => {
    const r: Record<string, string> = {};
    const pBase = base === 'USD' ? '1' : fmt.parse(rateIn.USD ?? '');
    if (!pBase || pBase === '0') return r;
    const usdPerBase = base === 'USD' ? '1' : usdPerBaseFromUsd(pBase);
    r[base] = usdPerBase;
    for (const [u, v] of Object.entries(rateIn)) {
      if (u === 'USD' || u === base) continue;
      const p = fmt.parse(v);
      if (p && p !== '0') r[u] = usdPerUnitFromBase(p, usdPerBase);
    }
    return r;
  });

  function inBase(amount: string, unit: string): string | null {
    try {
      return convert(amount, unit, base, usdRates);
    } catch (e) {
      if (e instanceof MissingRateError) return null;
      throw e;
    }
  }

  const visiblePlatforms = $derived((form?.platforms ?? []).filter((p) => p.status === 'open'));
  const isEmpty = (p: Platform) =>
    !!form?.previous &&
    !expanded[p.id] &&
    addingTo !== p.id &&
    openHoldings(p).length > 0 &&
    openHoldings(p).every(
      (h) =>
        (form!.previous!.values[h.id] ?? '0').replace(/[0.]/g, '') === '' &&
        (amountOf(h.id) === '0' || amountOf(h.id) === null) &&
        h.createdMonth !== month,
    );
  const groups = $derived(visiblePlatforms.filter((p) => !isEmpty(p)));
  const empties = $derived(visiblePlatforms.filter((p) => isEmpty(p)));

  const unitsInUse = $derived(
    groups
      .flatMap((p) => openHoldings(p))
      .filter((h) => {
        const a = amountOf(h.id);
        return a !== null && a !== '0';
      })
      .map((h) => h.unit),
  );
  const rateRows = $derived.by(() => {
    const req = requiredRateUnits(unitsInUse, base);
    if (!req.length) return [];
    return base === 'USD' ? req : ['USD', ...req.filter((u) => u !== base)];
  });

  const sourceName = (id: string) =>
    sourceLabel(id, app.config?.platformSources.find((s) => s.id === id)?.label ?? id);
  const platformTotal = (p: Platform) => {
    const parts = openHoldings(p).map((h) => inBase(amountOf(h.id) ?? '0', h.unit));
    return parts.some((x) => x === null) ? null : sum(parts as string[]);
  };

  async function save(e: SubmitEvent) {
    e.preventDefault();
    error = null;
    missing = [];
    if (!form) return;
    const bad = allHoldings.filter((h) => h.status === 'open' && parsed[h.id] === null);
    if (bad.length) {
      error = m.err_validation();
      document.getElementById(`v-${bad[0]!.id}`)?.focus();
      return;
    }
    const out: Record<string, string> = {};
    for (const p of visiblePlatforms)
      for (const h of openHoldings(p))
        out[h.id] = roundTo(amountOf(h.id) ?? '0', getUnit(h.unit).decimals);
    const rates: Record<string, string> = {};
    const need = requiredRateUnits(unitsInUse, base);
    for (const u of need) if (usdRates[u]) rates[u] = usdRates[u]!;
    missing = need.filter((u) => !rates[u]).map((u) => (u === base ? 'USD' : u));
    if (missing.length) {
      error = m.err_missing_rates();
      document.getElementById(`r-${missing[0]}`)?.focus();
      return;
    }
    const rateSources: Record<string, RateSource> = {};
    for (const u of Object.keys(rates))
      rateSources[u] = rateSrc[u === base ? 'USD' : u] ?? 'manual';
    busy = true;
    try {
      const d = await unwrap(
        api.PUT('/api/v1/checkins/{month}/draft', {
          params: { path: { month } },
          body: {
            ...(form.checkin ? { version: form.checkin.version } : {}),
            values: out,
            rates,
            rateSources,
            note: note.trim() || null,
          },
        }),
      );
      flow.start(month, d.version);
      navigate(`/checkin/review?month=${month}`);
    } catch (err) {
      error = errorText(err);
      if (err instanceof ApiError && err.code === 'conflict') void load();
    } finally {
      busy = false;
    }
  }
</script>

<svelte:head><title>{m.nav_checkin()} · Clovolio</title></svelte:head>

{#snippet pastPicker()}
  <div class="past">
    {#if picking}
      <SelectField
        label={m.past_month_label()}
        bind:value={pickMonth}
        options={form!.availableMonths
          .filter((x) => x !== form!.month)
          .map((x) => ({ value: x, label: fmt.month(x, true) }))}
      />
      <Button variant="ghost" onclick={() => pickMonth && navigate(`/checkin?month=${pickMonth}`)}>
        {m.add()}
      </Button>
    {:else}
      <button
        type="button"
        class="linkbtn"
        onclick={() => {
          picking = true;
          pickMonth = form!.availableMonths.find((x) => x !== form!.month) ?? '';
        }}
      >
        {m.add_past_month()}
      </button>
    {/if}
  </div>
{/snippet}

<section class="page">
  {#if loadError}
    <PageError message={loadError} onretry={load} />
  {:else if !form}
    <Skeleton h={28} w="40%" /><Skeleton h={180} r={12} /><Skeleton h={180} r={12} />
  {:else if saved}
    <EmptyState
      level={1}
      title={m.checkin_saved_title({ month: fmt.month(month, true) })}
      text={m.checkin_saved_text()}
    >
      <Button onclick={() => navigate('/')}>{m.back_to_goals()}</Button>
      {#if form.availableMonths.length}{@render pastPicker()}{/if}
    </EmptyState>
  {:else}
    {@const isPast = form.origin === 'backfilled'}
    <div class="head">
      <div>
        <h1>
          {isPast
            ? m.checkin_title({ month: fmt.month(month, true) })
            : m.checkin_title({ month: fmt.monthName(month) })}
          {#if isPast}<Badge>{m.backfilled()}</Badge>{/if}
        </h1>
        <p class="sub">
          {isPast ? m.checkin_past_sub({ month: fmt.month(month, true) }) : m.checkin_sub()}
        </p>
      </div>
      {#if form.availableMonths.length > 1}
        {@render pastPicker()}
      {/if}
    </div>

    {#if form.platforms.filter((p) => p.status === 'open').length === 0}
      <EmptyState title={m.checkin_empty_title()} text={m.checkin_empty_text()}>
        <Button variant="ghost" href="/import">{m.import_link()}</Button>
      </EmptyState>
      <AddPlatformForm
        onadded={(id) => {
          addingTo = id;
          void load();
        }}
      />
    {:else}
      <form onsubmit={save} novalidate>
        {#each groups as p (p.id)}
          {@const t = platformTotal(p)}
          <Card class="grp">
            <div class="ghead">
              <span class="gname">
                <strong>{p.name}</strong><Badge>{sourceName(p.source)}</Badge>
              </span>
              <span class="num gtotal">
                {t === null ? '' : m.platform_total({ amount: fmt.money(t, base) })}
              </span>
            </div>
            {#each openHoldings(p) as h (h.id)}
              {@const v = amountOf(h.id)}
              {@const conv = v ? inBase(v, h.unit) : null}
              <div class="frow">
                <label for="v-{h.id}" class="flabel">
                  <span class="hname">
                    {h.name}
                    {#if form.previous && h.createdMonth === month}<Badge tone="ok">
                        {m.new_badge()}
                      </Badge>{/if}
                  </span>
                  <span class="meta">
                    <ClassChip cls={h.assetClass as AssetClass} />{#if h.tag}<span class="help">
                        · {h.tag}
                      </span>{/if}
                  </span>
                </label>
                <div class="fin">
                  <MoneyInput
                    id="v-{h.id}"
                    unit={h.unit}
                    compact
                    bind:value={values[h.id]}
                    invalid={values[h.id] !== undefined && v === null}
                  />
                </div>
                <span class="num hint">
                  {h.unit !== base && conv ? m.about_value({ amount: fmt.money(conv, base) }) : ''}
                </span>
              </div>
            {/each}
            {#if addingTo === p.id}
              <AddHoldingForm
                platformId={p.id}
                baseCurrency={base}
                oncancel={() => (addingTo = null)}
                onadded={() => {
                  addingTo = null;
                  void load();
                }}
              />
            {:else}
              <button type="button" class="addh" onclick={() => (addingTo = p.id)}>
                {m.add_holding_to({ name: p.name })}
              </button>
            {/if}
          </Card>
        {/each}

        {#if empties.length}
          <div class="empties">
            <strong>{m.empty_platforms_title({ count: String(empties.length) })}</strong>
            <p class="help">{m.empty_platforms_help()}</p>
            {#each empties as p (p.id)}
              <div class="erow">
                <strong>{p.name}</strong>
                <button type="button" class="eact" onclick={() => (expanded[p.id] = true)}>
                  {m.add_balance()}
                </button>
              </div>
            {/each}
          </div>
        {/if}

        <AddPlatformForm
          label={m.new_platform_this_month()}
          onadded={(id) => {
            addingTo = id;
            void load();
          }}
        />

        {#if rateRows.length}
          <Card class="rates">
            <h2>{m.rates_title({ month: fmt.month(month) })}</h2>
            <p class="help">{m.rates_help()}</p>
            <div class="rgrid">
              {#each rateRows as u (u)}
                <div class="rrow">
                  <label for="r-{u}">{m.rate_label({ unit: u, base })}</label>
                  <MoneyInput
                    id="r-{u}"
                    unit={base}
                    compact
                    bind:value={rateIn[u]}
                    oninput={() => {
                      missing = missing.filter((x) => x !== u);
                      rateSrc[u] = 'manual';
                    }}
                    invalid={missing.includes(u)}
                    describedby={missing.includes(u) ? `r-${u}-err` : undefined}
                  />
                  {#if missing.includes(u)}<span class="err" id="r-{u}-err">{m.rate_needed()}</span>
                  {:else if rateIn[u]}<span class="help">
                      {rateSrc[u] === 'history'
                        ? m.rate_from_history()
                        : rateSrc[u] === 'provider'
                          ? m.rate_from_feed()
                          : m.rate_typed()}
                    </span>{/if}
                </div>
              {/each}
            </div>
          </Card>
        {/if}

        <Card class="notecard">
          <label for="month-note">{m.note_label()}</label>
          <input
            id="month-note"
            class="inp"
            bind:value={note}
            placeholder={m.note_ph()}
            maxlength="500"
          />
        </Card>

        <InlineError message={error} />
        <div class="acts">
          <Button type="submit" loading={busy}>{m.review_against_goals()}</Button>
          <Button variant="ghost" href="/">{m.cancel()}</Button>
        </div>
      </form>
    {/if}
  {/if}
</section>

<style>
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: flex-end;
    justify-content: space-between;
  }
  .head h1 {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 10px;
  }
  .past {
    display: flex;
    gap: 10px;
    align-items: flex-end;
    flex-wrap: wrap;
  }
  .linkbtn {
    background: none;
    border: 0;
    color: var(--ink);
    font-weight: 700;
    text-decoration: underline;
    min-height: 44px;
    padding: 0 2px;
  }
  form {
    display: flex;
    flex-direction: column;
    gap: 16px;
  }
  form :global(.grp) {
    padding: 6px 18px 12px;
  }
  .gname {
    display: inline-flex;
    gap: 8px;
    align-items: center;
  }
  .ghead {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    padding: 12px 0 8px;
    border-bottom: 1px solid var(--border);
  }
  .ghead strong {
    font-size: 17px;
  }
  .gtotal {
    margin-left: auto;
    font-size: 14px;
    color: var(--text-2);
  }
  .frow {
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    align-items: center;
    padding: 12px 0;
    border-bottom: 1px solid var(--line);
  }
  .flabel {
    flex: 1 1 220px;
    min-width: 0;
  }
  .hname {
    display: block;
    font-weight: 700;
    overflow-wrap: anywhere;
  }
  .meta {
    display: inline-flex;
    gap: 6px;
    align-items: center;
    margin-top: 2px;
  }
  .fin {
    flex: 0 1 260px;
    min-width: 190px;
  }
  .hint {
    flex: 0 0 120px;
    font-size: 13px;
    color: var(--text-2);
    text-align: right;
  }
  .addh {
    margin-top: 8px;
    background: none;
    border: 0;
    padding: 8px 0;
    color: var(--ink);
    font-weight: 700;
    min-height: 44px;
  }
  .empties {
    background: var(--ground);
    border: 1px solid var(--border);
    border-radius: var(--r-card);
    padding: 14px 18px;
  }
  .empties p {
    margin: 2px 0 6px;
  }
  .erow {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    border-top: 1px solid var(--line);
    padding: 6px 0 2px;
  }
  .eact {
    background: none;
    border: 0;
    color: var(--ink);
    font-weight: 700;
    font-size: 13px;
    min-height: 44px;
  }
  form :global(.rates),
  form :global(.notecard) {
    padding: 14px 18px;
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  form :global(.rates h2) {
    font-size: 17px;
  }
  form :global(.rates p) {
    margin: 0;
  }
  .rgrid {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
  }
  .rrow {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .rrow label,
  form :global(.notecard label) {
    font-weight: 700;
    font-size: 14px;
  }
  .err {
    font-size: 13px;
    color: var(--bad-fg);
  }
  .inp {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--border-strong);
    border-radius: var(--r-input);
    min-height: 44px;
    font-size: 16px;
    background: var(--surface);
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  @media (max-width: 760px) {
    .frow {
      gap: 8px;
    }
    .flabel,
    .fin {
      flex: 1 1 100%;
    }
    .hint {
      flex: 1 1 100%;
      text-align: left;
    }
  }
</style>
