<script lang="ts">
  /**
   * The app language, one dropdown everywhere. Each language is shown in its own name, with the
   * English name beside it, so people find theirs whatever language the page is in. The list
   * comes from the configured locales, so a new translation appears here by itself.
   */
  import SelectField from './SelectField.svelte';
  import { locales, m } from '../i18n.ts';

  let {
    value = $bindable(),
    id,
    help,
    onchange,
  }: { value: string; id?: string; help?: string; onchange?: (v: string) => void } = $props();

  // Native name and English name per locale; unknown codes fall back to the code itself.
  const NAMES: Record<string, [string, string]> = {
    en: ['English', 'English'],
    id: ['Bahasa Indonesia', 'Indonesian'],
  };
  const options = locales.map((code) => {
    const [native, english] = NAMES[code] ?? [code, code];
    return { value: code, label: native === english ? native : `${native} · ${english}` };
  });
</script>

<SelectField label={m.language()} bind:value {options} {id} {help} {onchange} />
