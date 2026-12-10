# Architecture

Clovolio is a goal-first net worth tracker for one household on a self-hosted server. Users set
**floors** (amounts their money must never go below) and **targets** (amounts to reach), record
their balances once a month in a **check-in**, and the app says whether every goal is still safe.
This repository is the open source, self-hosted edition (AGPL-3.0). It has no sign-up, billing or
bank sync; the extension points below leave room for a hosted build to add those.

Decisions with their reasons are in [docs/adr](adr/README.md).

## Layout

```
apps/server     Fastify 5 API, CLI, background jobs; serves the built web app
apps/web        Svelte 5 single-page app (Vite), code-defined router
packages/core   Pure domain logic: money, units, rates, goals, totals, formatting, import, backup
packages/db     Kysely types, SQLite/Postgres connection, migrations, test helpers
packages/config Shared tsconfig and ESLint presets
docker/         Dockerfile and compose files (SQLite, Postgres, dev Postgres)
docs/           Public docs: architecture, ADRs, self-hosting and user guides
```

Packages are workspace-internal (`workspace:*`) and never published. The server runs its
TypeScript directly on Node 24 (type stripping, ADR-0010); only the web app is built.

## Request flow

```
browser ──► Fastify: security (helmet CSP, rate limit, CSRF header) ─► session (signed cookie)
        ──► route guard (preParsing, before the body is read) ─► TypeBox schema
        ──► service (rules) ─► repo (Kysely)
        ──► @clovolio/core for every calculation ─► JSON (decimal strings)
```

- Server modules live in `apps/server/src/modules/<name>/`: `routes.ts` (TypeBox schemas, guards),
  `service.ts` (business rules), `repo.ts` (Kysely queries only). Every repo function takes
  `householdId` first.
- Errors are `{ "error": { "code", "message", "details?" } }` with an HTTP status; the web app maps
  codes to translated messages.
- The OpenAPI spec is generated from the route schemas (`pnpm gen:api`), and the web client types
  are generated from it. CI fails when either is stale.

## Data model

- One household per server; every domain table carries `household_id`, `created_at`,
  `updated_at` and an integer `version` (optimistic concurrency, ADR-0008).
- Ids are ULIDs; timestamps ISO-8601 UTC strings; months `YYYY-MM`.
- **Amounts and rates are decimal strings** end to end (ADR-0003). Database columns are TEXT.
- **Rates use a USD pivot** (`usd_per_unit` for every unit, IDR included). A saved check-in
  freezes the rates it used, so changing the base currency or later prices never rewrites history
  (ADR-0004).
- Main tables: `households`, `users`, `sessions`, `invites`, `recovery_codes`, `platforms`,
  `holdings`, `checkins` (+ `checkin_values`, `checkin_rates`, `checkin_moves`), `goals`
  (+ `goal_classes`, `goal_history`, `goal_plans`), `notes`, `life_events`, `assets`
  (+ `asset_values`), `buys`,
  `display_currencies`, `household_settings`, `import_profiles`, `price_cache`,
  `push_subscriptions`, `ai_summaries`, `audit_log`, `kv`.
- Migrations are portable (TEXT and INTEGER only), run on start, and are never edited after a
  release. Downstream builds add their own migration folders and never alter core tables.

## Money rules

- All money math happens in `packages/core` with decimal.js. No `parseFloat`, no `Number()` on
  amounts, no SQL sums; `pnpm check:money` enforces this (`// not money` marks safe conversions).
- Core is test-first with 100 % line coverage.
- Goals measure by asset class (in a fiat currency), in BTC units, in stablecoins (USDT), or gold
  by weight in troy ounces (PAXG, XAUT and XAU count one ounce each; gold grams by weight).
- Formatting (`en`, `id`): compact amounts on summaries ("Rp 161M" in English, "Rp 161 jt" in Indonesian), full
  amounts in inputs. English copy is plain English; translations may keep familiar English words.

## Main flows

- **Check-in:** draft → review (totals, every goal's state, where new money came from) → realign
  each broken floor (move money back, save over months, or lower the floor, with a required note
  that becomes a lesson) → save, which freezes the month.
- **Buy check:** what a buy does to the floors that count the paying class, against the latest
  check-in; optional 48-hour cooling-off.
- **Timeline:** headline figures (change, peak), liquid net worth per saved month with illiquid
  assets on top (total net worth), and numbered life-event pins; a life event is a name and a month.
- **Illiquid assets:** a house, car or business share with recorded values (purchase, yearly checks,
  typed values) and a yearly rate; between records the value follows the rate month by month (core
  `assetValueAt`). A check is due when the latest value is a year old. Goals never count them.
- **Import:** a sheet (long or wide layout) is parsed in core, previewed, then committed as
  "imported" months.
- **Backup:** one JSON file with every table, AES-256-GCM encrypted by default with an Argon2id
  key; restore validates the file, shows a per-table plan, then merges (newer `updated_at` wins)
  or replaces, in one transaction.

## Roles and privacy

- Owners can do everything; viewers read goals, goal history, timeline and totals.
- When the owner hides amounts, the server sends percentages of a reference instead of amounts
  (`masked: true`); notes and lessons are sent only when shared. Nothing hidden reaches the browser.
- Platforms, check-ins, buys, life events, illiquid assets, users, backups and AI summaries are
  owner-only.

## Security

- Argon2id passwords; one error message for an unknown email and a wrong password; failed-login
  limits per address + email and per email; optional TOTP two-step login with hashed single-use
  recovery codes; the TOTP secret is encrypted with a key derived from `SESSION_SECRET`.
- Sessions: signed HttpOnly cookies (Secure on https), stored as hashes, rotated on password and
  two-step changes.
- Every mutating request needs the `X-Requested-With` header (CSRF). Strict CSP with no inline
  scripts; the e2e suite fails on any CSP violation.
- `TRUST_PROXY` trusts a set number of proxies or given addresses, never every hop.
- Logs redact cookies, passwords, passphrases, keys, two-step codes and invite tokens.
- Backups never contain password hashes, two-step secrets, sessions, invites or push subscriptions.

## Background jobs

An in-process scheduler (croner, ADR-0006) runs in the single server process: prices every
30 minutes (crypto only while the app is in use), daily cleanup, and reminders (monthly check-in
on the 1st at 08:00 `TZ`, weekly goals on Sunday 19:00, cooling-off end). Each reminder is claimed
once in `kv`, so a restart never sends it twice. Run one instance per database.

## Prices

Providers implement a small interface (`supports`, `fetch`, optional `history`): CoinGecko (Demo
key) for coins, ExchangeRate-API daily for fiat, Frankfurter (ECB) for past months, gold per gram
and per troy ounce (XAU) from PAXG. One shared server cache; manual rates override.

## Web app

- `mountApp({ target, routes, slots, features })` is the single entry point. Routes come from a
  code-defined table with guards (`auth`, `owner`, `guest`, `setup`); pages load lazily.
- Shared state lives in small rune stores (`app`, the check-in flow); pages fetch through the typed
  client (`openapi-fetch`) with a simple loader, no client cache.
- UI building blocks in `lib/ui`, layout in `lib/layout`, feature cards in `lib/features`.
- Design system "Emas Terang": tokens as CSS variables in `apps/web/src/styles/tokens.css` (the
  only place hex values live), Plus Jakarta Sans self-hosted, no CDN or third-party calls.
- Every string exists in English and Bahasa Indonesia (Paraglide, `apps/web/messages`).
- Accessibility: WCAG AA contrast, 44 px touch targets, visible focus, reduced motion; axe runs on
  every page in the e2e suite.
- The service worker caches the app shell only, never API responses.

## Extension points

A downstream build reuses the packages and adds features without forking (ADR-0005):

- Server: `buildApp({ plugins, features, migrationFolders, platformSources, priceProviders,
notifiers, authProviders, scheduler })`; plugins mount under `/api/v1` and use `app.clovolio`
  (db, config, features, audit, notify) and the exported guards.
- Web: `mountApp` with extra routes, feature flags and components in named slots (`nav.extra`,
  `login.footer`, `settings.sections`, `platform.actions`, `goals.after`).

## Testing and CI

- Unit tests (core, web), integration tests with `app.inject()` on SQLite and Postgres, and a
  Playwright suite on desktop and phone with axe and an Indonesian layout check.
- CI on every pull request: lint, typecheck, money check, API types, tests on both databases,
  build, Playwright, Docker build; CodeQL; nightly WebKit (ADR-0009).
