# Changelog

All notable changes are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/) (0.x during beta).

## [Unreleased]

### Removed

- The sample downstream build (`examples/downstream-hello`) is no longer in the repository or CI.
  The extension API it exercised (ADR-0005) is unchanged.

## [1.0.0] - 2026-12-06

The first stable version of the self-hosted edition: everything in phase 1 of the plan, on SQLite
or Postgres.

### Added

- Postgres 17 is fully supported: the integration tests and the full browser test suite run on
  Postgres for every pull request.
- Upgrade-path tests: a database at the schema of every released version is migrated to the latest
  with its data checked, on SQLite and Postgres. Released migrations are pinned by checksum.

### Fixed

- The example downstream build type-checks with the server's web push types.
- CodeQL runs with the permissions it needs.

## [0.9.0] - 2026-12-06

### Added

- Two-step login with an authenticator app (TOTP): QR setup, 8 single-use recovery codes, the
  second login step, and `clovolio reset-totp <email>` for someone who lost both.
- AI monthly summary (optional): off without `AI_API_KEY` and until an owner turns it on;
  Settings shows the exact payload (totals by class and goal states, no names); notes only with a
  separate switch; 3 to 5 sentences stored with the month and shown on the timeline.
- Upgrades: before migrations change an existing SQLite database, a copy is saved to
  `/data/backups` (last 3 kept); after a major upgrade owners are asked to download a backup.
- Release pipeline: multi-arch image (amd64, arm64), SBOM, keyless cosign signing (publishing
  stays off until enabled), CodeQL, nightly Chromium and WebKit end-to-end runs, Postgres tests on
  every pull request, Changesets.
- Self-hosting guide (HTTPS with Caddy, Nginx or Traefik, email, backups, upgrades, recovering
  access) and user guides.
- Keyboard and accessibility checks in the end-to-end suite.

### Changed

- `TRUST_PROXY=true` now trusts exactly one proxy; a number trusts that many, or give proxy
  addresses. Clients can no longer choose their own address through `X-Forwarded-For`.

### Security

- Failed logins are also limited per account (20 in 15 minutes) across addresses.
- Invite tokens are redacted from request logs.
- Encrypted backups with edited key-derivation costs are refused before any work is done.
- Push subscriptions are accepted only for browser push services.
- Two-step codes cannot be replayed by parallel requests; recovery codes are hashed with a server
  key.

## [0.5.0] - 2026-12-06

### Added

- Household page: members, invites by email (through your SMTP server) or a single-use link that
  expires in 24 hours, role changes and removal (at least one owner stays).
- Viewers: read-only access to goals, goal history, timeline and totals. Owners choose whether
  viewers see amounts or only percentages and status, see notes and lessons, and get floor
  alerts. Masking happens on the server: hidden amounts are never sent.
- Reminders: monthly check-in (the 1st, 08:00 in `TZ`), weekly goals (Sunday 19:00), cooling-off
  end, and floor alerts for viewers; by email (SMTP) and web push. Each is sent once.
- Installable web app: manifest, icons, and a service worker that caches the app shell only
  (never API responses). Offline, the app shows a bar and disables inputs.
- `RATE_LIMIT_PER_MINUTE` sets the per-IP API limit (default 600).

### Changed

- Accounts, check-ins, buys, life events and backups are owner-only; viewers get 403.
- Route guards run before body validation, so a viewer gets 403 instead of a validation error.

### Fixed

- Accessibility: the saved check-in page has a level-1 heading; the life event amount has a label.
- Layout: the timeline no longer overflows at 320 px.

## [0.4.0] - 2026-12-06

### Added

- Check before buying: pick what pays for a buy and see, against the latest check-in, whether a
  floor breaks, by how much, and what is free to invest; your last lesson for that goal is shown.
  Buys can be logged, or held in a 48-hour cooling-off that you confirm or cancel afterwards; the
  Goals page shows a banner while a buy is cooling off.
- Backups: one JSON file (format version 1) with every table, encrypted by default with
  AES-256-GCM and an Argon2id key from your passphrase. Restore checks the format, every value and
  every link first and shows, per table, what is new, updated or kept; then merge (newer
  `updated_at` wins, matching by id or natural key) or replace everything. Secrets, sessions and
  push endpoints are never in a backup.
- One-way .xlsx export with a sheet per table.
- CLI: `clovolio backup [--out file] [--plain]` and `clovolio restore <file> [--mode merge|replace]`.

## [0.3.0] - 2026-12-06

### Added

- Spreadsheet import: upload .xlsx or .csv, or paste from Google Sheets; map columns for a long
  layout (one row per holding per month) or a wide layout (months as columns); preview months,
  new platforms and holdings, and rows that could not be read; import creates "imported" months
  with that month's rates, or rates you type where history has none. Mappings can be saved.
- Timeline: monthly bars of liquid net worth with cumulative life events on top, markers for life
  events and lowered floors.
- Life events with month and year (past allowed), category and amount; events before the first
  check-in count in every month.
- Goal history: every change to a goal's amount, date or classes is kept with the month and an
  optional reason.
- Targets can have a date: the card shows the monthly amount needed and whether last month kept
  pace.

## [0.2.0] - 2026-12-06

### Added

- Live prices: CoinGecko Demo key for coins (one batched call, at most every 10 minutes, only while
  the app is in use), daily fiat rates from ExchangeRate-API, gold per gram derived from PAXG,
  manual overrides, and a CoinGecko usage counter.
- Review step after each check-in: totals, change, every goal's state, and where the money for new
  holdings came from (new money or moved from another holding).
- Realign step for each broken floor: move money back, save over 1 to 12 months, or lower the
  floor; a note is required and becomes a lesson shown again later.
- Check-ins for past months ("backfilled"), with that month's rates where available
  (Frankfurter / ECB for currencies, CoinGecko within its window).
- Display currencies and "Show totals in"; the base currency can change without touching history.
- Notes API, settings, and a fuller "This server" card.

## [0.1.0] - 2026-12-06

### Added

- First-run setup, login with "keep me logged in", logout, password change, language per member.
- Platforms and holdings with asset classes, any supported currency, coin or gold unit; close,
  reopen and mark sold.
- Monthly check-in for the current month, prefilled from last month, with live conversion and
  rates frozen against USD.
- Floor and target goals by asset classes, BTC units or stablecoins in USDT; goal cards,
  coach line and summary strip.
- Accounts page with allocation by class.
- English and Bahasa Indonesia.
- `clovolio` CLI: `migrate`, `reset-password`, `create-user`, `seed-demo`.
- Extension API: `buildApp` plugins, features, migration folders and platform sources;
  `mountApp` routes and UI slots; example in `examples/downstream-hello`.
- Docker image and compose files for SQLite and Postgres.
