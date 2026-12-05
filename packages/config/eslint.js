// Shared ESLint flat config for the Clovolio workspace.
import tseslint from 'typescript-eslint';
import svelte from 'eslint-plugin-svelte';
import prettier from 'eslint-config-prettier';
import globals from 'globals';

/** @param {{ svelteConfig?: object }} [opts] */
export function clovolio(opts = {}) {
  return tseslint.config(
    {
      ignores: [
        '**/dist/**',
        '**/build/**',
        '**/coverage/**',
        '**/node_modules/**',
        '**/paraglide/**',
        '**/playwright-report/**',
        '**/test-results/**',
        'tmp/**',
        'apps/web/src/lib/api/schema.d.ts',
      ],
    },
    ...tseslint.configs.recommended,
    ...svelte.configs.recommended,
    prettier,
    ...svelte.configs.prettier,
    {
      languageOptions: { globals: { ...globals.node, ...globals.browser } },
      rules: {
        '@typescript-eslint/no-unused-vars': [
          'error',
          { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
        ],
        '@typescript-eslint/consistent-type-imports': 'error',
      },
    },
    {
      files: ['**/*.svelte', '**/*.svelte.ts'],
      languageOptions: {
        parserOptions: {
          parser: tseslint.parser,
          extraFileExtensions: ['.svelte'],
          svelteConfig: opts.svelteConfig,
        },
      },
    },
  );
}
