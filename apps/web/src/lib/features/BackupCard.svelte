<script lang="ts">
  /** Backup, restore and one-way .xlsx export. Owners only. */
  import Button from '../ui/Button.svelte';
  import Card from '../ui/Card.svelte';
  import InlineError from '../ui/InlineError.svelte';
  import Note from '../ui/Note.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import TextField from '../ui/TextField.svelte';
  import FilePicker from '../ui/FilePicker.svelte';
  import StrengthMeter from '../ui/StrengthMeter.svelte';
  import MatchNote from '../ui/MatchNote.svelte';
  import { api, unwrap } from '../api/client.ts';
  import { app } from '../stores/app.svelte.ts';
  import { errorText } from '../labels.ts';
  import { fmt, m } from '../i18n.ts';

  let tab = $state('export');

  // Back up
  let encrypt = $state(true);
  let passphrase = $state('');
  let passphrase2 = $state('');
  let exportError = $state<string | null>(null);
  let exportMsg = $state<string | null>(null);
  let exporting = $state(false);

  // What a backup would hold: file name, months and rows per table.
  let info = $state<{ counts: Record<string, number>; months: number } | null>(null);
  void unwrap(api.GET('/api/v1/backup/info'))
    .then((i) => (info = i))
    .catch((e) => (exportError = errorText(e)));
  const fileName = $derived(
    `clovolio-backup-${new Date().toISOString().slice(0, 10)}.json${encrypt ? '.enc' : ''}`,
  );

  async function download() {
    exportError = null;
    exportMsg = null;
    if (encrypt && passphrase.length < 8) {
      exportError = m.err_weak_passphrase();
      return;
    }
    if (encrypt && passphrase2 !== passphrase) {
      exportError = m.err_passphrase_mismatch();
      return;
    }
    exporting = true;
    try {
      const f = await unwrap(
        api.POST('/api/v1/backup/export', {
          body: encrypt ? { encrypt: true, passphrase } : { encrypt: false },
        }),
      );
      save(new Blob([f.content], { type: 'application/json' }), f.fileName);
      exportMsg = m.backup_saved({ file: f.fileName });
    } catch (e) {
      exportError = errorText(e);
    } finally {
      exporting = false;
    }
  }

  // Unencrypted only: the real file, fetched on demand for the preview and "Copy as text".
  const NL = String.fromCharCode(10);
  let plain = $state<string | null>(null);
  let copied = $state(false);
  async function plainFile() {
    plain ??= (await unwrap(api.POST('/api/v1/backup/export', { body: { encrypt: false } })))
      .content;
    return plain;
  }
  const filePreview = $derived(
    plain === null
      ? ''
      : (() => {
          const lines = JSON.stringify(JSON.parse(plain), null, 2).split(NL);
          return lines.slice(0, 40).join(NL) + (lines.length > 40 ? `${NL}  …` : '');
        })(),
  );
  async function lookInside(e: Event) {
    if ((e.currentTarget as HTMLDetailsElement).open && plain === null) {
      try {
        await plainFile();
      } catch (err) {
        exportError = errorText(err);
      }
    }
  }
  async function copyText() {
    exportError = null;
    copied = false;
    try {
      await navigator.clipboard.writeText(await plainFile());
      copied = true;
    } catch (err) {
      exportError =
        err instanceof Error && err.name !== 'ApiError' ? m.backup_copy_blocked() : errorText(err);
    }
  }

  function save(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  // Restore
  type Preview = Awaited<ReturnType<typeof validate>>;
  // One source: pasted text, or the text of a chosen file (shown in the same box).
  let text = $state('');
  const content = $derived(text.trim() || null);
  let restorePass = $state('');
  let preview = $state<Preview | null>(null);
  let restoreError = $state<string | null>(null);
  let restoreMsg = $state<string | null>(null);
  let mode = $state('merge');
  let replaceOk = $state(false);
  let checking = $state(false);
  let restoring = $state(false);

  const ROWS = [
    ['platforms', m.tbl_platforms],
    ['holdings', m.tbl_holdings],
    ['checkins', m.tbl_checkins],
    ['goals', m.tbl_goals],
    ['life_events', m.tbl_life_events],
    ['notes', m.tbl_notes],
  ] as const;

  function validate(c: string) {
    return unwrap(
      api.POST('/api/v1/backup/validate', {
        body: restorePass ? { content: c, passphrase: restorePass } : { content: c },
      }),
    );
  }

  function reset() {
    preview = null;
    restoreError = null;
    restoreMsg = null;
  }

  async function pick(e: Event) {
    const f = (e.currentTarget as HTMLInputElement).files?.[0];
    reset();
    text = f ? await f.text() : '';
  }

  async function check() {
    if (!content) return;
    checking = true;
    restoreError = null;
    preview = null;
    try {
      preview = await validate(content);
    } catch (e) {
      restoreError = errorText(e);
    } finally {
      checking = false;
    }
  }

  async function restore() {
    if (!content || !preview) return;
    restoring = true;
    restoreError = null;
    try {
      const m2 = mode as 'merge' | 'replace';
      await unwrap(
        api.POST('/api/v1/backup/restore', {
          body: restorePass
            ? { content, passphrase: restorePass, mode: m2 }
            : { content, mode: m2 },
        }),
      );
      restoreMsg = m2 === 'replace' ? m.restore_done_replace() : m.restore_done_merge();
      preview = null;
      text = '';
      restorePass = '';
      replaceOk = false;
      await app.refreshSummary();
    } catch (e) {
      restoreError = errorText(e);
    } finally {
      restoring = false;
    }
  }

  function cancel() {
    preview = null;
    text = '';
    restoreError = null;
    replaceOk = false;
  }
</script>

<Card class="backup-card" id="data">
  <div class="head">
    <div>
      <h2>{m.backup_title()}</h2>
      <p class="help">{m.backup_sub()}</p>
    </div>
    <Segmented
      label={m.backup_title()}
      bind:value={tab}
      options={[
        { value: 'export', label: m.backup_tab_export() },
        { value: 'restore', label: m.backup_tab_restore() },
        { value: 'sheet', label: m.backup_tab_sheet() },
      ]}
    />
  </div>

  {#if tab === 'export'}
    <div class="file">
      <span class="ficon" aria-hidden="true">JSON</span>
      <span class="fmeta">
        <strong>{fileName}</strong>
        {#if info}<span class="help num">
            {m.backup_file_meta({ months: String(info.months) })}
          </span>{/if}
      </span>
    </div>
    {#if info}
      <ul class="tiles">
        {#each ROWS as [key, label] (key)}
          <li><strong class="num">{info.counts[key] ?? 0}</strong><span>{label()}</span></li>
        {/each}
      </ul>
    {/if}
    <label class="check">
      <input type="checkbox" bind:checked={encrypt} />
      <span>
        <strong>{m.backup_encrypt()}</strong>
        <span class="help">{m.backup_encrypt_help()}</span>
      </span>
    </label>
    {#if encrypt}
      <TextField
        label={m.backup_passphrase()}
        type="password"
        autocomplete="new-password"
        help={m.backup_passphrase_help()}
        bind:value={passphrase}
      >
        {#snippet below()}<StrengthMeter value={passphrase} min={8} />{/snippet}
      </TextField>
      <TextField
        label={m.backup_passphrase_confirm()}
        type="password"
        autocomplete="new-password"
        bind:value={passphrase2}
      >
        {#snippet below()}<MatchNote
            value={passphrase}
            confirm={passphrase2}
            kind="passphrase"
          />{/snippet}
      </TextField>
    {:else}
      <Note>{m.backup_plain_warn()}</Note>
      <details class="look" ontoggle={lookInside}>
        <summary>{m.backup_look_inside()}</summary>
        <pre>{filePreview}</pre>
      </details>
    {/if}
    <InlineError message={exportError} />
    <div class="acts">
      <Button loading={exporting} onclick={download}>{m.backup_download()}</Button>
      {#if !encrypt}
        <Button variant="ghost" onclick={copyText}>
          {copied ? m.backup_copied() : m.backup_copy()}
        </Button>
      {/if}
      {#if exportMsg}<span class="help" role="status">{exportMsg}</span>{/if}
    </div>
  {:else if tab === 'restore'}
    <ol>
      <li>{m.restore_step1()}</li>
      <li>{m.restore_step2()}</li>
      <li>{m.restore_step3()}</li>
    </ol>
    <div class="fld">
      <label for="restore-file">{m.restore_file()}</label>
      <FilePicker id="restore-file" accept=".json,.enc,application/json" onchange={pick} />
    </div>
    <div class="fld">
      <label for="restore-text">{m.restore_paste()}</label>
      <textarea
        id="restore-text"
        class="inp mono"
        rows="4"
        spellcheck="false"
        autocomplete="off"
        placeholder={'{"format": "clovolio-backup", "version": 1, ...}'}
        bind:value={text}
        oninput={reset}></textarea>
    </div>
    <TextField
      label={m.restore_passphrase()}
      type="password"
      autocomplete="off"
      bind:value={restorePass}
    />
    <InlineError message={restoreError} />
    {#if preview}
      <div class="valid" role="status">
        <strong>
          {m.restore_valid({ version: '1', date: fmt.date(preview.exportedAt) })}
        </strong>
        <span>{m.restore_summary({ code: preview.baseCurrency })}</span>
      </div>
      <div class="rows">
        {#each ROWS as [key, label] (key)}
          {@const s = preview.summary[key]}
          {#if s}
            <div class="row">
              <strong>{label()}</strong>
              <span class="num">
                {m.restore_row({ new: s.new, updated: s.updated, kept: s.kept })}
              </span>
            </div>
          {/if}
        {/each}
      </div>
      <fieldset>
        <legend>{m.restore_how()}</legend>
        {#each [['merge', m.restore_merge, m.restore_merge_detail], ['replace', m.restore_replace, m.restore_replace_detail]] as const as [v, l, d] (v)}
          <label class="mode" class:on={mode === v}>
            <input type="radio" name="restore-mode" value={v} bind:group={mode} />
            <span><strong>{l()}</strong><span class="meta">{d()}</span></span>
          </label>
        {/each}
      </fieldset>
      {#if mode === 'replace'}
        <label class="check">
          <input type="checkbox" bind:checked={replaceOk} />
          <span>{m.restore_replace_ok()}</span>
        </label>
      {/if}
      <div class="acts">
        <Button
          variant={mode === 'replace' ? 'danger' : 'primary'}
          loading={restoring}
          disabled={mode === 'replace' && !replaceOk}
          onclick={restore}
        >
          {m.restore_button()}
        </Button>
        <Button variant="ghost" onclick={cancel}>{m.cancel()}</Button>
      </div>
    {:else}
      <div class="acts">
        <Button variant="ghost" loading={checking} disabled={!content} onclick={check}>
          {m.restore_check()}
        </Button>
      </div>
    {/if}
    {#if restoreMsg}<Note>{restoreMsg}</Note>{/if}
  {:else}
    <p class="text">{m.sheet_text()}</p>
    <div class="acts">
      <Button variant="ghost" href="/api/v1/export.xlsx" download>{m.sheet_download()}</Button>
    </div>
  {/if}
</Card>

<style>
  :global(.backup-card) {
    padding: 18px;
    display: flex;
    flex-direction: column;
    gap: 14px;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    justify-content: space-between;
    align-items: center;
  }
  h2 {
    margin: 0;
    font-size: 18px;
  }
  .help {
    margin: 2px 0 0;
  }
  .look {
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }
  .look summary {
    cursor: pointer;
    padding: 10px 12px;
    background: var(--surface-2);
    font-size: 13px;
    font-weight: 700;
    min-height: 44px;
    display: flex;
    align-items: center;
  }
  .look pre {
    margin: 0;
    padding: 12px;
    font-size: 12px;
    line-height: 1.5;
    overflow: auto;
    max-height: 240px;
    background: var(--surface);
  }
  .file {
    display: flex;
    gap: 12px;
    align-items: center;
    background: var(--surface-2);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px 14px;
  }
  .ficon {
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 10px;
    background: var(--ink);
    color: var(--gold);
    display: flex;
    align-items: center;
    justify-content: center;
    font-weight: 800;
    font-size: 12px;
  }
  .fmeta {
    min-width: 0;
    display: flex;
    flex-direction: column;
  }
  .fmeta strong {
    overflow-wrap: anywhere;
  }
  .tiles {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(120px, 100%), 1fr));
    gap: 8px;
  }
  .tiles li {
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 8px 10px;
    display: flex;
    flex-direction: column;
  }
  .tiles strong {
    font-size: 18px;
  }
  .tiles span {
    font-size: 12px;
    color: var(--text-2);
  }
  .check {
    display: flex;
    gap: 10px;
    align-items: flex-start;
    cursor: pointer;
    min-height: 44px;
  }
  .check input {
    width: 20px;
    height: 20px;
    flex: none;
    margin: 2px 0 0;
  }
  .check strong {
    display: block;
    font-size: 14px;
  }
  .acts {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
  }
  ol {
    margin: 0;
    padding-left: 20px;
    font-size: 14px;
    color: var(--text-2);
    line-height: 1.6;
  }
  .fld {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  .fld label {
    font-weight: 600;
    font-size: 14px;
  }
  .inp {
    border: 1px solid var(--border-strong);
    border-radius: var(--r-money);
    padding: 9px 10px;
    min-height: 44px;
    background: var(--surface);
  }
  .mono {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    resize: vertical;
    min-height: 96px;
  }
  .valid {
    background: var(--warn-bg);
    border: 1px solid var(--warn-border);
    color: var(--warn-fg);
    border-radius: 10px;
    padding: 12px 14px;
    display: flex;
    flex-direction: column;
    gap: 2px;
    font-size: 14px;
  }
  .rows {
    border: 1px solid var(--line);
    border-radius: 10px;
    overflow: hidden;
  }
  .row {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: 8px;
    padding: 9px 12px;
    font-size: 14px;
  }
  .row + .row {
    border-top: 1px solid var(--line);
  }
  .row span {
    color: var(--text-2);
    text-align: right;
  }
  fieldset {
    border: 0;
    padding: 0;
    margin: 0;
    display: flex;
    gap: 10px;
    flex-wrap: wrap;
  }
  legend {
    font-weight: 600;
    font-size: 14px;
    margin-bottom: 6px;
  }
  .mode {
    flex: 1 1 220px;
    display: flex;
    gap: 10px;
    align-items: flex-start;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    padding: 12px 14px;
    cursor: pointer;
  }
  .mode.on {
    border: 2px solid var(--ink);
  }
  .meta {
    display: block;
    font-size: 13px;
    color: var(--text-2);
  }
  .text {
    margin: 0;
    font-size: 14px;
    color: var(--text-2);
  }
</style>
