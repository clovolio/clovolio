<script lang="ts">
  import { type Cell, type ImportMapping, UNITS, parseMonthCell, parseSheet } from '@clovolio/core';
  import Badge from '../lib/ui/Badge.svelte';
  import Button from '../lib/ui/Button.svelte';
  import Card from '../lib/ui/Card.svelte';
  import InlineError from '../lib/ui/InlineError.svelte';
  import MoneyInput from '../lib/ui/MoneyInput.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import SelectField from '../lib/ui/SelectField.svelte';
  import { ApiError, api, unwrap } from '../lib/api/client.ts';
  import type { ImportPreview, ImportProfile } from '../lib/api/types.ts';
  import { app } from '../lib/stores/app.svelte.ts';
  import { errorText } from '../lib/labels.ts';
  import { fmt, locale, m } from '../lib/i18n.ts';

  type Sheet = { name: string; rows: Cell[][] };
  type Role = 'month' | 'platform' | 'holding' | 'amount' | 'unit' | 'assetClass' | 'note';
  const ROLES: Role[] = ['month', 'platform', 'holding', 'amount', 'unit', 'assetClass', 'note'];
  const roleLabel: Record<Role, () => string> = {
    month: m.col_month,
    platform: m.col_platform,
    holding: m.col_holding,
    amount: m.col_amount,
    unit: m.col_unit,
    assetClass: m.col_class,
    note: m.col_note,
  };

  let step = $state(1);
  let error = $state<string | null>(null);
  let busy = $state(false);
  let pasted = $state('');
  let fileInput = $state<HTMLInputElement>();

  let sheets = $state<Sheet[]>([]);
  let sheetIndex = $state('0');
  let mapping = $state<ImportMapping>({
    layout: 'long',
    headerRow: 0,
    locale: locale(),
    columns: {},
    defaults: { unit: app.me?.household.baseCurrency ?? 'IDR' },
  });
  let headerRowText = $state('1');
  let profiles = $state<ImportProfile[]>([]);
  let profileName = $state('');
  let profileMsg = $state<string | null>(null);

  let preview = $state<ImportPreview | null>(null);
  let overwrite = $state(false);
  let rates = $state<Record<string, string>>({});
  let missingText = $state<string | null>(null);
  let done = $state<{
    imported: string[];
    skipped: string[];
    platformsCreated: number;
    holdingsCreated: number;
  } | null>(null);

  const rows = $derived(sheets[Number(sheetIndex)]?.rows ?? []); // not money
  const header = $derived(rows[mapping.headerRow] ?? []);
  const text = (c: Cell | undefined) => (c === null || c === undefined ? '' : String(c));
  const colOptions = $derived([
    { value: '', label: m.col_none() },
    ...header.map((h, i) => ({
      value: String(i),
      label: m.col_label({ n: String(i + 1), title: text(h).slice(0, 30) }),
    })),
  ]);
  const base = $derived(app.me?.household.baseCurrency ?? 'IDR');

  void unwrap(api.GET('/api/v1/import/profiles')).then((p) => (profiles = p.items));

  /** Guess columns from header names (English and Indonesian). */
  function guess() {
    const h = header.map((x) => text(x).toLowerCase());
    const find = (re: RegExp) => {
      const i = h.findIndex((x) => re.test(x));
      return i >= 0 ? i : undefined;
    };
    const monthCols = h.filter((x) => parseMonthCell(x)).length;
    mapping.layout = monthCols >= 2 ? 'wide' : 'long';
    mapping.columns = {
      month: mapping.layout === 'long' ? find(/^(month|bulan|date|tanggal|period)/) : undefined,
      platform: find(/platform|bank|broker|akun|account|exchange/),
      holding: find(/holding|asset|aset|name|nama|produk|instrument/),
      amount:
        mapping.layout === 'long' ? find(/amount|jumlah|nilai|saldo|balance|value/) : undefined,
      unit: find(/unit|currency|mata uang|satuan|ccy/),
      assetClass: find(/class|kelas|jenis|type/),
      note: find(/note|catatan|event|keterangan/),
    };
  }

  async function read(kind: 'file' | 'paste') {
    error = null;
    busy = true;
    try {
      let body: { kind: 'xlsx'; data: string } | { kind: 'text'; text: string };
      if (kind === 'paste') body = { kind: 'text', text: pasted };
      else {
        const f = fileInput?.files?.[0];
        if (!f) return;
        if (f.size > 10 * 1024 * 1024) throw new ApiError(400, 'file_too_large', '');
        if (/\.xlsx$/i.test(f.name)) {
          const bytes = new Uint8Array(await f.arrayBuffer());
          let bin = '';
          for (let i = 0; i < bytes.length; i += 0x8000)
            bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
          body = { kind: 'xlsx', data: btoa(bin) };
        } else body = { kind: 'text', text: await f.text() };
      }
      const r = await unwrap(api.POST('/api/v1/import/parse', { body }));
      sheets = r.sheets as Sheet[];
      sheetIndex = '0';
      headerRowText = '1';
      mapping.headerRow = 0;
      guess();
      step = 2;
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }

  function setCol(role: Role, v: string) {
    mapping.columns = { ...mapping.columns, [role]: v === '' ? undefined : Number(v) }; // not money
  }
  function setHeaderRow(v: string) {
    headerRowText = v;
    const n = Number.parseInt(v, 10); // not money
    if (n >= 1 && n <= rows.length) mapping.headerRow = n - 1;
  }

  // Live summary in the browser through @clovolio/core (doc 06 §9).
  const live = $derived.by(() => {
    try {
      const r = parseSheet(rows, $state.snapshot(mapping) as ImportMapping);
      return {
        ok: true as const,
        months: r.months.length,
        values: r.rowsRead,
        errors: r.errors.length,
      };
    } catch {
      return { ok: false as const };
    }
  });

  async function check() {
    error = null;
    busy = true;
    try {
      preview = await unwrap(
        api.POST('/api/v1/import/preview', {
          body: { rows, mapping: $state.snapshot(mapping) as never },
        }),
      );
      step = 3;
    } catch (e) {
      error = errorText(e);
    } finally {
      busy = false;
    }
  }

  async function saveProfile() {
    if (!profileName.trim()) return;
    try {
      await unwrap(
        api.POST('/api/v1/import/profiles', {
          body: { name: profileName, mapping: $state.snapshot(mapping) as never },
        }),
      );
      profiles = (await unwrap(api.GET('/api/v1/import/profiles'))).items;
      profileName = '';
      profileMsg = m.mapping_saved();
    } catch (e) {
      error = errorText(e);
    }
  }
  function useProfile(p: ImportProfile) {
    mapping = structuredClone(p.mapping) as ImportMapping;
    headerRowText = String(mapping.headerRow + 1);
  }

  const rateUnits = $derived.by(() => {
    const u = new Set(preview?.months.flatMap((x) => x.rateUnits) ?? []);
    if (!u.size) return [];
    return base === 'USD' ? [...u] : ['USD', ...[...u].filter((x) => x !== 'USD')];
  });
  const toImport = $derived(
    preview?.months.filter((x) => !x.future && (overwrite || x.existing !== 'saved')).length ?? 0,
  );

  async function commit() {
    error = null;
    missingText = null;
    busy = true;
    try {
      const typed: Record<string, string> = {};
      for (const [u, v] of Object.entries(rates)) {
        const p = fmt.parse(v);
        if (p && p !== '0') typed[u] = p;
      }
      done = await unwrap(
        api.POST('/api/v1/import/commit', {
          body: { rows, mapping: $state.snapshot(mapping) as never, overwrite, rates: typed },
        }),
      );
      await app.refreshSummary();
    } catch (e) {
      error = errorText(e);
      if (e instanceof ApiError && e.code === 'missing_rates') {
        const months = (e.details as { months: Record<string, string[]> }).months;
        missingText = m.missing_rates_months({
          list: Object.entries(months)
            .map(([mo, us]) => `${fmt.month(mo)} (${us.join(', ')})`)
            .join('; '),
        });
      }
    } finally {
      busy = false;
    }
  }
  const reasonText = (reason: string, value: string) =>
    (
      ({
        bad_month: m.reason_bad_month,
        bad_amount: m.reason_bad_amount,
        bad_unit: m.reason_bad_unit,
        duplicate: m.reason_duplicate,
      }) as Record<string, (p: { value: string }) => string>
    )[reason]?.({ value }) ??
    (
      {
        missing_holding: m.reason_missing_holding,
        no_month_columns: m.reason_no_month_columns,
      } as Record<string, () => string>
    )[reason]?.() ??
    reason;
</script>

<svelte:head><title>{m.import_title()} · Clovolio</title></svelte:head>

<section class="page">
  <div>
    <h1>{m.import_title()}</h1>
    <p class="sub">{m.import_sub()}</p>
  </div>

  {#if done}
    <Card class="pad">
      <h2>{m.import_done({ n: String(done.imported.length) })}</h2>
      <p class="help">
        {m.import_done_text({
          platforms: String(done.platformsCreated),
          holdings: String(done.holdingsCreated),
          skipped: String(done.skipped.length),
        })}
      </p>
      <div class="acts">
        <Button href="/timeline">{m.nav_timeline()}</Button><Button variant="ghost" href="/">
          {m.back_to_goals()}
        </Button>
      </div>
    </Card>
  {:else}
    <p class="step">
      {m.import_step({ n: String(step) })} · {[
        m.import_step1(),
        m.import_step2(),
        m.import_step3(),
      ][step - 1]}
    </p>

    {#if step === 1}
      <Card class="pad">
        <label class="lbl" for="imp-file">{m.import_file()}</label>
        <input
          id="imp-file"
          bind:this={fileInput}
          type="file"
          accept=".xlsx,.csv,.tsv,.txt"
          class="file"
          onchange={() => read('file')}
        />
        <label class="lbl" for="imp-paste">{m.import_paste()}</label>
        <textarea id="imp-paste" class="inp" rows="6" bind:value={pasted}></textarea>
        <div>
          <Button onclick={() => read('paste')} loading={busy} disabled={!pasted.trim()}>
            {m.import_read()}
          </Button>
        </div>
      </Card>
    {:else if step === 2}
      <Card class="pad">
        {#if sheets.length > 1}
          <SelectField
            label={m.import_sheet()}
            bind:value={sheetIndex}
            onchange={() => {
              mapping.headerRow = 0;
              headerRowText = '1';
              guess();
            }}
            options={sheets.map((s, i) => ({ value: String(i), label: s.name }))}
          />
        {/if}
        <div class="lbl">{m.import_layout()}</div>
        <Segmented
          label={m.import_layout()}
          value={mapping.layout}
          onchange={(v) => (mapping.layout = v as 'long' | 'wide')}
          options={[
            { value: 'long', label: m.layout_long() },
            { value: 'wide', label: m.layout_wide() },
          ]}
        />
        <div class="cols">
          <div class="f">
            <label class="lbl" for="imp-header">{m.import_header_row()}</label>
            <input
              id="imp-header"
              class="inp"
              type="number"
              min="1"
              max={rows.length}
              value={headerRowText}
              oninput={(e) => setHeaderRow((e.currentTarget as HTMLInputElement).value)}
            />
          </div>
          <div class="f">
            <div class="lbl">{m.import_number_format()}</div>
            <Segmented
              label={m.import_number_format()}
              value={mapping.locale}
              onchange={(v) => (mapping.locale = v as 'en' | 'id')}
              options={[
                { value: 'en', label: m.number_en() },
                { value: 'id', label: m.number_id() },
              ]}
            />
          </div>
        </div>
        <div class="cols">
          {#each ROLES.filter((r) => mapping.layout === 'long' || (r !== 'month' && r !== 'amount' && r !== 'note')) as role (role)}
            <div class="f">
              <SelectField
                label={roleLabel[role]()}
                value={mapping.columns[role] === undefined ? '' : String(mapping.columns[role])}
                onchange={(v) => setCol(role, v)}
                options={colOptions}
              />
            </div>
          {/each}
          <div class="f">
            <SelectField
              label={m.default_unit()}
              value={mapping.defaults.unit ?? ''}
              onchange={(v) => (mapping.defaults = { ...mapping.defaults, unit: v || undefined })}
              options={[
                { value: '', label: m.col_none() },
                ...Object.keys(UNITS).map((u) => ({ value: u, label: u })),
              ]}
            />
          </div>
          <div class="f">
            <label class="lbl" for="imp-plat">{m.default_platform()}</label>
            <input
              id="imp-plat"
              class="inp"
              value={mapping.defaults.platform ?? ''}
              oninput={(e) =>
                (mapping.defaults = {
                  ...mapping.defaults,
                  platform: (e.currentTarget as HTMLInputElement).value || undefined,
                })}
            />
          </div>
        </div>

        <p class="summary num" role="status">
          {#if live.ok}{m.live_summary({
              months: String(live.months),
              values: String(live.values),
              errors: String(live.errors),
            })}{:else}{m.err_invalid_mapping()}{/if}
        </p>

        <div class="lbl">{m.first_rows()}</div>
        <div class="tablewrap">
          <table>
            <tbody>
              {#each rows.slice(0, 10) as r, i (i)}
                <tr class:hdr={i === mapping.headerRow}>
                  {#each r as c, j (j)}<td>{text(c)}</td>{/each}
                </tr>
              {/each}
            </tbody>
          </table>
        </div>

        {#if profiles.length}
          <div class="lbl">{m.saved_mappings()}</div>
          <ul class="profiles">
            {#each profiles as p (p.id)}<li>
                <span>{p.name}</span><button
                  type="button"
                  class="lnk"
                  onclick={() => useProfile(p)}
                >
                  {m.use_mapping()}
                </button>
              </li>{/each}
          </ul>
        {/if}
        <div class="row">
          <label class="sr-only" for="imp-pname">{m.mapping_name()}</label>
          <input
            id="imp-pname"
            class="inp grow"
            bind:value={profileName}
            placeholder={m.mapping_name()}
          />
          <Button variant="ghost" onclick={saveProfile} disabled={!profileName.trim()}>
            {m.save_mapping()}
          </Button>
        </div>
        {#if profileMsg}<p class="help">{profileMsg}</p>{/if}

        <div class="acts">
          <Button onclick={check} loading={busy} disabled={!live.ok}>{m.preview_btn()}</Button>
          <Button variant="ghost" onclick={() => (step = 1)}>{m.back()}</Button>
        </div>
      </Card>
    {:else if preview}
      <Card class="pad">
        <h2>{m.preview_months()}</h2>
        <ul class="months">
          {#each preview.months as mo (mo.month)}
            <li>
              <strong>{fmt.month(mo.month)}</strong>
              <span class="num">
                {m.preview_values({ n: String(mo.values) })}{mo.total
                  ? ` · ${fmt.money(mo.total, preview.baseCurrency)}`
                  : ''}
              </span>
              {#if mo.future}<Badge>
                  {m.preview_future()}
                </Badge>{:else if mo.existing === 'saved'}<Badge>
                  {overwrite ? m.preview_exists_over() : m.preview_exists()}
                </Badge>{/if}
            </li>
          {/each}
        </ul>
        <label class="check">
          <input type="checkbox" bind:checked={overwrite} /> <span>{m.overwrite()}</span>
        </label>
      </Card>
      <Card class="pad">
        <h2>{m.preview_new_platforms()}</h2>
        <ul class="plats">
          {#each preview.platforms as p (p.name)}
            <li>
              <strong>{p.name}</strong>
              {#if !p.exists}<Badge tone="ok">{m.preview_new()}</Badge>{/if}
              <span class="help">
                {p.holdings
                  .map((h) => `${h.name} (${h.unit})${h.exists ? '' : ' ·' + m.preview_new()}`)
                  .join(', ')}
              </span>
            </li>
          {/each}
        </ul>
      </Card>
      {#if preview.errors.length}
        <Card class="pad">
          <h2>{m.preview_errors()}</h2>
          <ul class="errs">
            {#each preview.errors.slice(0, 50) as e (e.row + e.reason + e.value)}<li>
                {m.err_row({ row: String(e.row), reason: reasonText(e.reason, e.value) })}
              </li>{/each}
          </ul>
        </Card>
      {/if}
      {#if rateUnits.length}
        <Card class="pad">
          <h2>{m.fallback_rates()}</h2>
          <p class="help">{m.fallback_rates_help()}</p>
          <div class="cols">
            {#each rateUnits as u (u)}
              <div class="f">
                <label class="lbl" for="fr-{u}">{m.rate_label({ unit: u, base })}</label>
                <MoneyInput id="fr-{u}" unit={base} compact bind:value={rates[u]} />
              </div>
            {/each}
          </div>
        </Card>
      {/if}
      <InlineError message={missingText} />
      <div class="acts">
        <Button onclick={commit} loading={busy} disabled={toImport === 0}>
          {m.import_btn({ n: String(toImport) })}
        </Button>
        <Button variant="ghost" onclick={() => (step = 2)}>{m.back()}</Button>
      </div>
    {/if}
    <InlineError message={missingText ? null : error} />
  {/if}
</section>

<style>
  .page :global(.pad) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .step {
    margin: 0;
    font-size: 13px;
    font-weight: 700;
    color: var(--text-3);
  }
  .lbl {
    font-weight: 600;
    font-size: 14px;
  }
  .file {
    min-height: 44px;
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
  textarea.inp {
    font-family: inherit;
    resize: vertical;
  }
  .cols {
    display: grid;
    gap: 12px;
    grid-template-columns: repeat(auto-fit, minmax(min(200px, 100%), 1fr));
  }
  .f {
    display: flex;
    flex-direction: column;
    gap: 6px;
    min-width: 0;
  }
  .summary {
    margin: 0;
    font-weight: 600;
  }
  .tablewrap {
    overflow-x: auto;
    border: 1px solid var(--line);
    border-radius: 8px;
  }
  table {
    border-collapse: collapse;
    font-size: 13px;
    min-width: 100%;
  }
  td {
    border-bottom: 1px solid var(--line);
    padding: 6px 8px;
    white-space: nowrap;
  }
  tr.hdr td {
    font-weight: 700;
    background: var(--surface-2);
  }
  .profiles,
  .months,
  .plats,
  .errs {
    list-style: none;
    margin: 0;
    padding: 0;
    font-size: 14px;
  }
  .profiles li,
  .months li,
  .plats li {
    display: flex;
    flex-wrap: wrap;
    gap: 6px 10px;
    align-items: center;
    border-bottom: 1px solid var(--line);
    padding: 6px 0;
  }
  .plats .help {
    flex: 1 1 100%;
  }
  .errs li {
    padding: 3px 0;
    color: var(--bad-fg);
  }
  .lnk {
    background: none;
    border: 0;
    text-decoration: underline;
    color: var(--ink);
    min-height: 44px;
  }
  .row {
    display: flex;
    gap: 8px;
    flex-wrap: wrap;
  }
  .grow {
    flex: 1 1 200px;
    width: auto;
  }
  .check {
    display: flex;
    gap: 10px;
    align-items: center;
    min-height: 44px;
    font-size: 14px;
  }
  .check input {
    width: 20px;
    height: 20px;
    accent-color: var(--ink);
  }
  .acts {
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  p {
    margin: 0;
  }
</style>
